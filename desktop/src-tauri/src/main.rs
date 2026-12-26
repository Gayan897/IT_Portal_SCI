#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::Mutex;
use std::time::Duration;

use tauri::{
    menu::{CheckMenuItem, Menu, MenuItem, PredefinedMenuItem},
    tray::{MouseButton, MouseButtonState, TrayIconBuilder, TrayIconEvent},
    AppHandle, Manager, WindowEvent, Wry,
};
use tauri_plugin_autostart::ManagerExt as AutostartExt;
use tauri_plugin_dialog::{DialogExt, MessageDialogButtons, MessageDialogKind};
use tauri_plugin_opener::OpenerExt;
use tauri_plugin_updater::UpdaterExt;
use url::Url;

const DEFAULT_PORTAL_URL: &str = "https://itportalsci-production.up.railway.app";
const MAIN_WINDOW_LABEL: &str = "main";
const TRAY_ID: &str = "main-tray";
const MENU_SHOW: &str = "show";
const MENU_BROWSER: &str = "browser";
const MENU_AUTOSTART: &str = "autostart";
const MENU_UPDATES: &str = "updates";
const MENU_QUIT: &str = "quit";

/// Set right before an intentional process exit so close-to-tray does not intercept it.
static QUITTING: AtomicBool = AtomicBool::new(false);

struct AutostartMenuItem(Mutex<Option<CheckMenuItem<Wry>>>);

fn portal_url() -> Url {
    let configured = std::env::var("SCI_PORTAL_URL")
        .ok()
        .filter(|value| !value.trim().is_empty())
        .unwrap_or_else(|| {
            option_env!("SCI_PORTAL_URL")
                .unwrap_or(DEFAULT_PORTAL_URL)
                .to_string()
        });
    let trimmed = configured.trim().trim_end_matches('/');

    Url::parse(trimmed).unwrap_or_else(|error| {
        eprintln!("[SCI ITSM] Invalid SCI_PORTAL_URL '{trimmed}': {error}. Falling back to {DEFAULT_PORTAL_URL}");
        Url::parse(DEFAULT_PORTAL_URL).expect("default portal URL must be valid")
    })
}

fn is_autostart_launch() -> bool {
    std::env::args().any(|arg| arg == "--minimized" || arg == "--hidden")
}

fn show_main_window(app: &AppHandle) {
    if let Some(window) = app.get_webview_window(MAIN_WINDOW_LABEL) {
        let _ = window.unminimize();
        let _ = window.show();
        let _ = window.set_focus();
    }
}

fn create_main_window(app: &tauri::App) -> tauri::Result<()> {
    let portal = portal_url();
    let portal_origin = portal.origin().ascii_serialization();
    let navigation_handle = app.handle().clone();

    let window = tauri::WebviewWindowBuilder::new(
        app,
        MAIN_WINDOW_LABEL,
        tauri::WebviewUrl::External(portal),
    )
    .title("SCI ITSM & Service Desk")
    .inner_size(1360.0, 860.0)
    .min_inner_size(1024.0, 680.0)
    .center()
    .visible(false)
    .on_navigation(move |url| {
        if url.origin().ascii_serialization() == portal_origin || url.scheme() == "about" {
            return true;
        }

        // Keep the app window locked to the portal origin. Other links open in the
        // user's default browser instead of turning the desktop shell into a browser.
        if matches!(url.scheme(), "http" | "https") {
            let _ = navigation_handle
                .opener()
                .open_url(url.as_str().to_string(), None::<&str>);
        }
        false
    })
    .build()?;

    if is_autostart_launch() {
        let _ = window.hide();
    } else {
        let _ = window.show();
        let _ = window.set_focus();
    }

    Ok(())
}

/// Enable launch-at-startup once on the first packaged launch. A marker file in the app
/// config directory makes sure a later opt-out from the tray is remembered.
fn ensure_default_autostart(app: &tauri::App) {
    if cfg!(debug_assertions) {
        return;
    }
    if std::env::var("SCI_DESKTOP_DISABLE_AUTOSTART").ok().as_deref() == Some("1") {
        return;
    }

    let Ok(config_dir) = app.path().app_config_dir() else {
        return;
    };
    let marker = config_dir.join("autostart-initialized");
    if marker.exists() {
        return;
    }

    let launcher = app.autolaunch();
    if launcher.enable().is_ok() || launcher.is_enabled().unwrap_or(false) {
        let _ = std::fs::create_dir_all(&config_dir);
        let _ = std::fs::write(&marker, b"1");
    }
}

fn setup_tray(app: &tauri::App) -> tauri::Result<()> {
    let autostart_enabled = app.autolaunch().is_enabled().unwrap_or(false);

    let show_item = MenuItem::with_id(app, MENU_SHOW, "Open SCI ITSM", true, None::<&str>)?;
    let browser_item = MenuItem::with_id(
        app,
        MENU_BROWSER,
        "Open in Browser",
        true,
        None::<&str>,
    )?;
    let separator_one = PredefinedMenuItem::separator(app)?;
    let autostart_item = CheckMenuItem::with_id(
        app,
        MENU_AUTOSTART,
        "Launch at Startup",
        true,
        autostart_enabled,
        None::<&str>,
    )?;
    let updates_item = MenuItem::with_id(
        app,
        MENU_UPDATES,
        "Check for Updates...",
        true,
        None::<&str>,
    )?;
    let separator_two = PredefinedMenuItem::separator(app)?;
    let quit_item = MenuItem::with_id(app, MENU_QUIT, "Quit SCI ITSM", true, None::<&str>)?;

    app.manage(AutostartMenuItem(Mutex::new(Some(autostart_item.clone()))));

    let menu = Menu::with_items(
        app,
        &[
            &show_item,
            &browser_item,
            &separator_one,
            &autostart_item,
            &updates_item,
            &separator_two,
            &quit_item,
        ],
    )?;

    let mut tray_builder = TrayIconBuilder::with_id(TRAY_ID)
        .menu(&menu)
        .show_menu_on_left_click(false)
        .tooltip("SCI ITSM & Service Desk")
        .on_menu_event(handle_menu_event)
        .on_tray_icon_event(|tray, event| {
            if let TrayIconEvent::Click {
                button: MouseButton::Left,
                button_state: MouseButtonState::Up,
                ..
            } = event
            {
                show_main_window(tray.app_handle());
            }
        });

    if let Some(icon) = app.default_window_icon() {
        tray_builder = tray_builder.icon(icon.clone());
    }

    tray_builder.build(app)?;
    Ok(())
}

fn handle_menu_event(app: &AppHandle, event: tauri::menu::MenuEvent) {
    match event.id().as_ref() {
        MENU_SHOW => show_main_window(app),
        MENU_BROWSER => {
            let _ = app
                .opener()
                .open_url(portal_url().as_str().to_string(), None::<&str>);
        }
        MENU_AUTOSTART => toggle_autostart(app),
        MENU_UPDATES => spawn_update_check(app.clone(), true),
        MENU_QUIT => {
            QUITTING.store(true, Ordering::SeqCst);
            app.exit(0);
        }
        _ => {}
    }
}

fn toggle_autostart(app: &AppHandle) {
    let launcher = app.autolaunch();
    let was_enabled = launcher.is_enabled().unwrap_or(false);
    let result = if was_enabled {
        launcher.disable()
    } else {
        launcher.enable()
    };

    match result {
        Ok(()) => {
            let now_enabled = launcher.is_enabled().unwrap_or(!was_enabled);
            if let Some(state) = app.try_state::<AutostartMenuItem>() {
                if let Ok(guard) = state.0.lock() {
                    if let Some(item) = guard.as_ref() {
                        let _ = item.set_checked(now_enabled);
                    }
                }
            }
        }
        Err(error) => {
            app.dialog()
                .message(format!("Could not change the startup setting.\n\n{error}"))
                .title("SCI ITSM")
                .kind(MessageDialogKind::Error)
                .show(|_| {});
        }
    }
}

fn spawn_update_check(app: AppHandle, interactive: bool) {
    tauri::async_runtime::spawn(async move {
        run_update_check(app, interactive).await;
    });
}

async fn run_update_check(app: AppHandle, interactive: bool) {
    let updater = match app.updater() {
        Ok(updater) => updater,
        Err(error) => {
            if interactive {
                show_update_error(&app, "Update Check Failed", &error.to_string());
            }
            return;
        }
    };

    match updater.check().await {
        Ok(Some(update)) => {
            let version = update.version.clone();
            let current_version = app.package_info().version.to_string();
            let notes = update.body.clone().unwrap_or_default();
            let mut message = format!(
                "SCI ITSM {version} is available (installed: {current_version}).\n\nInstall it now? The app will close briefly while the update installs."
            );
            if !notes.trim().is_empty() {
                message.push_str("\n\n");
                message.push_str(notes.trim());
            }

            let app_for_dialog = app.clone();
            app.dialog()
                .message(message)
                .title("Update Available")
                .kind(MessageDialogKind::Info)
                .buttons(MessageDialogButtons::OkCancelCustom(
                    "Install Update".to_string(),
                    "Later".to_string(),
                ))
                .show(move |install| {
                    if !install {
                        return;
                    }

                    let app_for_install = app_for_dialog.clone();
                    tauri::async_runtime::spawn(async move {
                        let result = update
                            .download_and_install(|_chunk_len, _content_len| {}, || {})
                            .await;
                        if let Err(error) = result {
                            show_update_error(
                                &app_for_install,
                                "Update Failed",
                                &error.to_string(),
                            );
                        }
                    });
                });
        }
        Ok(None) => {
            if interactive {
                app.dialog()
                    .message(format!(
                        "SCI ITSM {} is up to date.",
                        app.package_info().version
                    ))
                    .title("No Updates Available")
                    .kind(MessageDialogKind::Info)
                    .show(|_| {});
            }
        }
        Err(error) => {
            if interactive {
                show_update_error(&app, "Update Check Failed", &error.to_string());
            }
        }
    }
}

fn show_update_error(app: &AppHandle, title: &str, detail: &str) {
    app.dialog()
        .message(format!(
            "Unable to check or install updates right now.\n\n{detail}"
        ))
        .title(title)
        .kind(MessageDialogKind::Error)
        .show(|_| {});
}

fn main() {
    tauri::Builder::default()
        // Single-instance must be registered first so a second launch focuses the existing app.
        .plugin(tauri_plugin_single_instance::init(|app, args, _cwd| {
            let launched_hidden = args
                .iter()
                .any(|arg| arg == "--minimized" || arg == "--hidden");
            if !launched_hidden {
                show_main_window(app);
            }
        }))
        .plugin(
            tauri_plugin_autostart::Builder::new()
                .arg("--minimized")
                .app_name("SCI ITSM")
                .build(),
        )
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_opener::init())
        .plugin(tauri_plugin_updater::Builder::new().build())
        .setup(|app| {
            ensure_default_autostart(app);
            create_main_window(app)?;
            setup_tray(app)?;

            // Background update check on launch. Offline failures stay silent; a found
            // update still asks the user before installing.
            let update_handle = app.handle().clone();
            tauri::async_runtime::spawn(async move {
                let _ = tauri::async_runtime::spawn_blocking(|| {
                    std::thread::sleep(Duration::from_secs(20));
                })
                .await;
                spawn_update_check(update_handle, false);
            });

            Ok(())
        })
        .on_window_event(|window, event| {
            if let WindowEvent::CloseRequested { api, .. } = event {
                if !QUITTING.load(Ordering::SeqCst) {
                    api.prevent_close();
                    let _ = window.hide();
                }
            }
        })
        .run(tauri::generate_context!())
        .expect("error while running SCI ITSM desktop application");
}
