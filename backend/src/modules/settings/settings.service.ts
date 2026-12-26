import { Injectable, Logger, OnModuleInit } from '@nestjs/common';
import { FirebaseService } from '../../firebase/firebase.service';

export interface PlatformSettings {
  general: {
    organizationName: string;
    portalTitle: string;
    supportEmail: string;
    timezone: string;
    ticketPrefix: string;
    assetIdPrefix: string;
    defaultCompany: string;
    maintenanceBanner: string;
    maintenanceMode: boolean;
  };
  workflows: {
    allowSelfRegistration: boolean;
    requireHodApprovalForAssets: boolean;
    autoAssignNewTickets: boolean;
    enableRealtimeNotifications: boolean;
    autoCloseResolvedDays: number;
  };
  businessHours: {
    startHour: number;
    endHour: number;
    workingDays: number[];
    slaEscalationEnabled: boolean;
  };
  email: {
    smtpHost: string;
    smtpPort: number;
    smtpUser: string;
    smtpFromName: string;
    hasSmtpPassword: boolean;
    notifyOnTicketCreated: boolean;
    notifyOnTicketAssigned: boolean;
    notifyOnTicketReply: boolean;
    notifyOnAssetAssigned: boolean;
  };
  security: {
    sessionTimeoutMinutes: number;
    maxFailedLoginAttempts: number;
    lockoutDurationMinutes: number;
    minPasswordLength: number;
    enforceAuditLogging: boolean;
  };
  updatedAt?: string;
  updatedBy?: string;
}

@Injectable()
export class SettingsService implements OnModuleInit {
  private readonly logger = new Logger(SettingsService.name);
  private readonly COLLECTION = 'system_config';
  private readonly DOC_ID = 'platform_settings';
  private readonly SETTINGS_CACHE_TTL_MS = 5 * 60_000;
  private cachedSettings: { at: number; value: PlatformSettings } | null = null;

  constructor(private firebaseService: FirebaseService) {}

  onModuleInit() {
    // Load persisted SMTP overrides in background so startup never blocks
    void this.hydrateRuntimeSmtpFromFirestore().catch(() => {});
  }

  private getDefaults(): PlatformSettings {
    return {
      general: {
        organizationName: 'Steradian Capital Investments',
        portalTitle: 'NEXUS Enterprise ITSM Platform',
        supportEmail: process.env.SMTP_USER || 'int.it@steradiancapital.com',
        timezone: 'Asia/Colombo',
        ticketPrefix: 'INC',
        assetIdPrefix: 'AST',
        defaultCompany: 'SCI',
        maintenanceBanner: '',
        maintenanceMode: false,
      },
      workflows: {
        allowSelfRegistration: true,
        requireHodApprovalForAssets: true,
        autoAssignNewTickets: false,
        enableRealtimeNotifications: true,
        autoCloseResolvedDays: 7,
      },
      businessHours: {
        startHour: 9,
        endHour: 18,
        workingDays: [1, 2, 3, 4, 5],
        slaEscalationEnabled: true,
      },
      email: {
        smtpHost: process.env.SMTP_HOST || 'smtp.gmail.com',
        smtpPort: parseInt(process.env.SMTP_PORT || '587', 10),
        smtpUser: process.env.SMTP_USER || 'int.it@steradiancapital.com',
        smtpFromName: process.env.SMTP_FROM_NAME || 'Steradian Capital IT Admin',
        hasSmtpPassword: Boolean(process.env.SMTP_PASS),
        notifyOnTicketCreated: true,
        notifyOnTicketAssigned: true,
        notifyOnTicketReply: true,
        notifyOnAssetAssigned: true,
      },
      security: {
        sessionTimeoutMinutes: 60,
        maxFailedLoginAttempts: 5,
        lockoutDurationMinutes: 30,
        minPasswordLength: 8,
        enforceAuditLogging: true,
      },
    };
  }

  private applySmtpToEnv(emailSection?: Record<string, any>) {
    if (!emailSection) return;
    if (emailSection.smtpHost) process.env.SMTP_HOST = String(emailSection.smtpHost).trim();
    if (emailSection.smtpPort) process.env.SMTP_PORT = String(emailSection.smtpPort);
    if (emailSection.smtpUser) process.env.SMTP_USER = String(emailSection.smtpUser).trim();
    if (emailSection.smtpFromName) process.env.SMTP_FROM_NAME = String(emailSection.smtpFromName).trim();
    if (emailSection.smtpPass && String(emailSection.smtpPass).trim()) {
      process.env.SMTP_PASS = String(emailSection.smtpPass).trim();
    }
  }

  private async hydrateRuntimeSmtpFromFirestore() {
    try {
      const snap = await this.firebaseService.doc(this.COLLECTION, this.DOC_ID).get();
      if (snap.exists) {
        const data = snap.data() as any;
        this.applySmtpToEnv(data?.email);
      }
    } catch (err: any) {
      this.logger.warn(`Could not hydrate runtime SMTP settings: ${err?.message || err}`);
    }
  }

  private sanitizeResponse(raw: any): PlatformSettings {
    const defaults = this.getDefaults();
    const rawEmail = raw?.email || {};
    const { smtpPass, ...safeEmail } = rawEmail;

    return {
      general: { ...defaults.general, ...(raw?.general || {}) },
      workflows: { ...defaults.workflows, ...(raw?.workflows || {}) },
      businessHours: { ...defaults.businessHours, ...(raw?.businessHours || {}) },
      email: {
        ...defaults.email,
        ...safeEmail,
        hasSmtpPassword: Boolean(smtpPass || process.env.SMTP_PASS),
      },
      security: { ...defaults.security, ...(raw?.security || {}) },
      updatedAt: raw?.updatedAt || undefined,
      updatedBy: raw?.updatedBy || undefined,
    };
  }

  async getSettings(): Promise<PlatformSettings> {
    if (
      this.cachedSettings &&
      Date.now() - this.cachedSettings.at < this.SETTINGS_CACHE_TTL_MS
    ) {
      return this.cachedSettings.value;
    }
    try {
      const doc = await this.firebaseService.doc(this.COLLECTION, this.DOC_ID).get();
      if (!doc.exists) {
        const defaults = this.getDefaults();
        this.cachedSettings = { at: Date.now(), value: defaults };
        return defaults;
      }
      const value = this.sanitizeResponse(doc.data());
      this.cachedSettings = { at: Date.now(), value };
      return value;
    } catch (err: any) {
      this.logger.warn(`Failed to read settings from Firestore, returning cached/default values: ${err?.message}`);
      return this.cachedSettings?.value || this.getDefaults();
    }
  }

  async updateSettings(payload: Partial<PlatformSettings> & { email?: any }, updatedBy?: string) {
    let existingRaw: any = {};
    try {
      const doc = await this.firebaseService.doc(this.COLLECTION, this.DOC_ID).get();
      if (doc.exists) existingRaw = doc.data() || {};
    } catch {
      // fall through
    }

    const defaults = this.getDefaults();
    const nextEmail: any = {
      ...defaults.email,
      ...(existingRaw.email || {}),
      ...(payload.email || {}),
    };

    // Preserve existing stored password unless a new non-empty smtpPass is supplied
    if (payload.email && !String(payload.email.smtpPass || '').trim()) {
      if (existingRaw.email?.smtpPass) {
        nextEmail.smtpPass = existingRaw.email.smtpPass;
      } else {
        delete nextEmail.smtpPass;
      }
    }

    const nextDoc = {
      general: { ...defaults.general, ...(existingRaw.general || {}), ...(payload.general || {}) },
      workflows: { ...defaults.workflows, ...(existingRaw.workflows || {}), ...(payload.workflows || {}) },
      businessHours: {
        ...defaults.businessHours,
        ...(existingRaw.businessHours || {}),
        ...(payload.businessHours || {}),
      },
      email: nextEmail,
      security: { ...defaults.security, ...(existingRaw.security || {}), ...(payload.security || {}) },
      updatedAt: new Date().toISOString(),
      updatedBy: updatedBy || 'System Administrator',
    };

    this.applySmtpToEnv(nextEmail);
    await this.firebaseService.doc(this.COLLECTION, this.DOC_ID).set(nextDoc, { merge: true });
    const sanitized = this.sanitizeResponse(nextDoc);
    this.cachedSettings = { at: Date.now(), value: sanitized };
    return sanitized;
  }
}
