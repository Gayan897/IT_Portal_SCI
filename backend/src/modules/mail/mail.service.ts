import { Injectable, Logger } from '@nestjs/common';
import * as nodemailer from 'nodemailer';
import { Transporter } from 'nodemailer';

@Injectable()
export class MailService {
  private readonly logger = new Logger(MailService.name);

  // Dynamic transporter factory to support runtime .env changes and Google Workspace / Outlook hosts
  private getTransporter(overrideHost?: string): Transporter {
    const host = overrideHost || process.env.SMTP_HOST || 'smtp.gmail.com';
    const port = parseInt(process.env.SMTP_PORT || '587', 10);
    const user = process.env.SMTP_USER || 'int.it@steradiancapital.com';
    const pass = process.env.SMTP_PASS || 'Admin@#$543';

    return nodemailer.createTransport({
      host,
      port,
      secure: port === 465,
      requireTLS: port === 587,
      auth: user && pass ? { user, pass } : undefined,
      tls: {
        rejectUnauthorized: false,
      },
    });
  }

  private get fromAddress(): string {
    const fromName = process.env.SMTP_FROM_NAME || 'Steradian Capital IT Admin';
    const fromUser = process.env.SMTP_USER || 'int.it@steradiancapital.com';
    return `"${fromName}" <${fromUser}>`;
  }

  async sendHodCredentials(options: {
    toEmail: string;
    toName: string;
    company: string;
    department: string;
    password: string;
    portalUrl?: string;
  }): Promise<{ success: boolean; messageId?: string; error?: string }> {
    const portalUrl = options.portalUrl || 'http://localhost:5175';

    const html = `
<!DOCTYPE html>
<html>
<head>
  <meta charset="UTF-8" />
  <style>
    body { font-family: Arial, sans-serif; background: #f4f6f8; margin: 0; padding: 0; }
    .wrapper { max-width: 580px; margin: 32px auto; background: #ffffff; border-radius: 12px; overflow: hidden; box-shadow: 0 4px 24px rgba(0,0,0,0.08); }
    .header { background: linear-gradient(135deg, #1e3a5f 0%, #2563eb 100%); padding: 32px 36px; }
    .header h1 { color: #fff; margin: 0; font-size: 20px; letter-spacing: 0.5px; }
    .header p { color: rgba(255,255,255,0.75); margin: 6px 0 0; font-size: 13px; }
    .body { padding: 32px 36px; }
    .body p { color: #374151; font-size: 14px; line-height: 1.6; }
    .cred-box { background: #f8fafc; border: 1px solid #e2e8f0; border-left: 4px solid #2563eb; border-radius: 8px; padding: 20px 24px; margin: 20px 0; }
    .cred-row { display: flex; align-items: center; margin-bottom: 10px; }
    .cred-label { color: #6b7280; font-size: 12px; font-weight: 600; text-transform: uppercase; letter-spacing: 0.5px; min-width: 130px; }
    .cred-value { color: #111827; font-size: 13px; font-family: 'Courier New', monospace; font-weight: 700; }
    .btn { display: inline-block; background: #2563eb; color: #ffffff !important; text-decoration: none; padding: 12px 28px; border-radius: 8px; font-size: 14px; font-weight: 600; margin-top: 8px; }
    .notice { background: #fffbeb; border: 1px solid #fcd34d; border-radius: 8px; padding: 14px 18px; margin-top: 20px; color: #92400e; font-size: 12px; }
    .footer { background: #f8fafc; padding: 18px 36px; text-align: center; color: #9ca3af; font-size: 11px; border-top: 1px solid #f1f5f9; }
  </style>
</head>
<body>
  <div class="wrapper">
    <div class="header">
      <h1>🔐 HOD Portal Access Credentials</h1>
      <p>Official dispatch from Steradian Capital IT Department</p>
    </div>
    <div class="body">
      <p>Dear <strong>${options.toName}</strong>,</p>
      <p>
        You have been appointed as <strong>Head of Department (HOD)</strong> for the
        <strong>${options.department}</strong> department at <strong>${options.company}</strong>.
        Your exclusive HOD monitoring portal access credentials are listed below.
      </p>

      <div class="cred-box">
        <div class="cred-row">
          <span class="cred-label">Portal URL</span>
          <span class="cred-value">${portalUrl}</span>
        </div>
        <div class="cred-row">
          <span class="cred-label">Company Email</span>
          <span class="cred-value">${options.toEmail}</span>
        </div>
        <div class="cred-row">
          <span class="cred-label">Password</span>
          <span class="cred-value">${options.password}</span>
        </div>
        <div class="cred-row">
          <span class="cred-label">Department</span>
          <span class="cred-value">${options.department}</span>
        </div>
        <div class="cred-row" style="margin-bottom:0">
          <span class="cred-label">Company</span>
          <span class="cred-value">${options.company}</span>
        </div>
      </div>

      <a href="${portalUrl}" class="btn">🚀 Access HOD Portal</a>

      <div class="notice">
        <strong>⚠ Security Notice:</strong> This message contains confidential credentials.
        Please change your password upon first login. Do not share these credentials with anyone.
        If you did not expect this email, contact the IT Department immediately.
      </div>
    </div>
    <div class="footer">
      Sent by Steradian Capital IT Management System &nbsp;•&nbsp; ${new Date().getFullYear()}<br/>
      This is an automated message dispatched by the IT Manager.
    </div>
  </div>
</body>
</html>`;

    const text = `HOD Portal Access Credentials
==============================
Portal URL : ${portalUrl}
Email      : ${options.toEmail}
Password   : ${options.password}
Department : ${options.department}
Company    : ${options.company}

⚠ Please change your password after first login.
Sent by IT Manager — Steradian Capital.`;

    const transporter = this.getTransporter();
    try {
      const info = await transporter.sendMail({
        from: this.fromAddress,
        to: `"${options.toName}" <${options.toEmail}>`,
        subject: `🔐 HOD Portal Access Credentials — ${options.department}, ${options.company}`,
        text,
        html,
      });

      this.logger.log(`HOD credentials email dispatched → ${options.toEmail} [${info.messageId}]`);
      return { success: true, messageId: info.messageId };
    } catch (err: any) {
      const isAuthError =
        err?.responseCode === 535 ||
        err?.message?.includes('535') ||
        err?.code === 'EAUTH' ||
        err?.message?.includes('BadCredentials') ||
        err?.message?.includes('Username and Password not accepted');

      const host = process.env.SMTP_HOST || 'smtp.gmail.com';
      const user = process.env.SMTP_USER || 'int.it@steradiancapital.com';
      const isGoogle = host.includes('gmail') || host.includes('google');

      if (isAuthError) {
        const errMsg = isGoogle
          ? `Google Workspace Authentication Failed (535): Google requires a 16-character App Password. Generate an App Password at https://myaccount.google.com/apppasswords for ${user} and set in backend/.env -> SMTP_PASS (or configure SMTP relay in admin.google.com).`
          : `SMTP Authentication Unsuccessful (535): Verify credentials for ${user} or generate an App Password.`;

        this.logger.error(
          `Failed to send HOD credentials email to ${options.toEmail}: ${err?.message}\n` +
          `[GOOGLE WORKSPACE EMAIL FIX GUIDE]:\n` +
          `1. Sign in as ${user} at https://myaccount.google.com/apppasswords\n` +
          `2. Generate a 16-character App Password (name it "Ticketing Platform")\n` +
          `3. Copy the 16 characters and update SMTP_PASS in backend/.env\n` +
          `4. (Optional via Google Admin): In admin.google.com > Apps > Google Workspace > Gmail > Routing, configure "SMTP relay service".`
        );
        return { success: false, error: errMsg };
      }

      this.logger.error(`Failed to send HOD credentials email to ${options.toEmail}: ${err?.message}`);
      return { success: false, error: err?.message };
    }
  }

  async sendUserCredentials(options: {
    toEmail: string;
    toName: string;
    role: string;
    company: string;
    department: string;
    password: string;
    portalUrl?: string;
  }): Promise<{ success: boolean; messageId?: string; error?: string }> {
    const defaultPortalUrl =
      options.role === 'HOD'
        ? 'http://localhost:5175'
        : options.role === 'IT_MANAGER' || options.role === 'IT_ASSISTANT' || options.role === 'SYSTEM_ADMIN'
        ? 'http://localhost:5174'
        : 'http://localhost:5173';
    const portalUrl = options.portalUrl || defaultPortalUrl;

    const portalName =
      options.role === 'HOD'
        ? 'HOD Executive Portal'
        : options.role === 'IT_MANAGER' || options.role === 'IT_ASSISTANT' || options.role === 'SYSTEM_ADMIN'
        ? 'IT Management & Admin Console'
        : 'Employee Self-Service Desk';

    const html = `
<!DOCTYPE html>
<html>
<head>
  <meta charset="UTF-8" />
  <style>
    body { font-family: Arial, sans-serif; background: #f4f6f8; margin: 0; padding: 0; }
    .wrapper { max-width: 580px; margin: 32px auto; background: #ffffff; border-radius: 12px; overflow: hidden; box-shadow: 0 4px 24px rgba(0,0,0,0.08); }
    .header { background: linear-gradient(135deg, #0f172a 0%, #1e40af 100%); padding: 32px 36px; }
    .header h1 { color: #fff; margin: 0; font-size: 20px; letter-spacing: 0.5px; }
    .header p { color: rgba(255,255,255,0.75); margin: 6px 0 0; font-size: 13px; }
    .body { padding: 32px 36px; }
    .body p { color: #374151; font-size: 14px; line-height: 1.6; }
    .cred-box { background: #f8fafc; border: 1px solid #e2e8f0; border-left: 4px solid #1e40af; border-radius: 8px; padding: 20px 24px; margin: 20px 0; }
    .cred-row { display: flex; align-items: center; margin-bottom: 10px; }
    .cred-label { color: #6b7280; font-size: 12px; font-weight: 600; text-transform: uppercase; letter-spacing: 0.5px; min-width: 130px; }
    .cred-value { color: #111827; font-size: 13px; font-family: 'Courier New', monospace; font-weight: 700; }
    .btn { display: inline-block; background: #1e40af; color: #ffffff !important; text-decoration: none; padding: 12px 28px; border-radius: 8px; font-size: 14px; font-weight: 600; margin-top: 8px; }
    .notice { background: #fffbeb; border: 1px solid #fcd34d; border-radius: 8px; padding: 14px 18px; margin-top: 20px; color: #92400e; font-size: 12px; }
    .footer { background: #f8fafc; padding: 18px 36px; text-align: center; color: #9ca3af; font-size: 11px; border-top: 1px solid #f1f5f9; }
  </style>
</head>
<body>
  <div class="wrapper">
    <div class="header">
      <h1>🔐 IT Service Portal Login Credentials</h1>
      <p>Official dispatch from Steradian Capital IT Department</p>
    </div>
    <div class="body">
      <p>Dear <strong>${options.toName}</strong>,</p>
      <p>
        Your official corporate user account for the <strong>Steradian Capital IT Service Desk</strong> has been provisioned by the IT Administrator.
        Your login credentials to access the <strong>${portalName}</strong> are provided below.
      </p>

      <div class="cred-box">
        <div class="cred-row">
          <span class="cred-label">Portal URL</span>
          <span class="cred-value">${portalUrl}</span>
        </div>
        <div class="cred-row">
          <span class="cred-label">Working Email</span>
          <span class="cred-value">${options.toEmail}</span>
        </div>
        <div class="cred-row">
          <span class="cred-label">Temporary Password</span>
          <span class="cred-value">${options.password}</span>
        </div>
        <div class="cred-row">
          <span class="cred-label">Assigned Role</span>
          <span class="cred-value">${options.role}</span>
        </div>
        <div class="cred-row">
          <span class="cred-label">Department</span>
          <span class="cred-value">${options.department}</span>
        </div>
        <div class="cred-row" style="margin-bottom:0">
          <span class="cred-label">Company</span>
          <span class="cred-value">${options.company}</span>
        </div>
      </div>

      <a href="${portalUrl}" class="btn">🚀 Sign In to IT Portal</a>

      <div class="notice">
        <strong>⚠ Security Notice:</strong> This message contains confidential credentials dispatched to your official working email.
        Please change your password immediately after your first sign in. Do not share your login details with any third parties.
      </div>
    </div>
    <div class="footer">
      Sent by Steradian Capital IT Administration &nbsp;•&nbsp; ${new Date().getFullYear()}<br/>
      Sender: hw@steradiancapital.com (IT Manager)
    </div>
  </div>
</body>
</html>`;

    const text = `IT Service Portal Login Credentials
========================================
Portal URL        : ${portalUrl} (${portalName})
Working Email     : ${options.toEmail}
Temporary Password: ${options.password}
Assigned Role     : ${options.role}
Department        : ${options.department}
Company           : ${options.company}

⚠ Please change your password after your first login.
Sent by IT Administrator — Steradian Capital (hw@steradiancapital.com).`;

    const transporter = this.getTransporter();
    try {
      const info = await transporter.sendMail({
        from: this.fromAddress,
        to: `"${options.toName}" <${options.toEmail}>`,
        subject: `🔐 Your IT Service Portal Login Credentials — ${options.company}`,
        text,
        html,
      });

      this.logger.log(`User credentials email dispatched → ${options.toEmail} [${info.messageId}]`);
      return { success: true, messageId: info.messageId };
    } catch (err: any) {
      const isAuthError =
        err?.responseCode === 535 ||
        err?.message?.includes('535') ||
        err?.code === 'EAUTH' ||
        err?.message?.includes('BadCredentials') ||
        err?.message?.includes('Username and Password not accepted');

      const host = process.env.SMTP_HOST || 'smtp.gmail.com';
      const user = process.env.SMTP_USER || 'int.it@steradiancapital.com';
      const isGoogle = host.includes('gmail') || host.includes('google');

      if (isAuthError) {
        const errMsg = isGoogle
          ? `Google Workspace Authentication Failed (535): Google requires a 16-character App Password. Generate an App Password at https://myaccount.google.com/apppasswords for ${user} and set in backend/.env -> SMTP_PASS (or configure SMTP relay in admin.google.com).`
          : `SMTP Authentication Unsuccessful (535): Verify credentials for ${user} or generate an App Password.`;

        this.logger.error(
          `Failed to send user credentials email to ${options.toEmail}: ${err?.message}\n` +
          `[GOOGLE WORKSPACE EMAIL FIX GUIDE]:\n` +
          `1. Sign in as ${user} at https://myaccount.google.com/apppasswords\n` +
          `2. Generate a 16-character App Password (name it "Ticketing Platform")\n` +
          `3. Copy the 16 characters and update SMTP_PASS in backend/.env\n` +
          `4. (Optional via Google Admin): In admin.google.com > Apps > Google Workspace > Gmail > Routing, configure "SMTP relay service".`
        );
        return { success: false, error: errMsg };
      }

      this.logger.error(`Failed to send user credentials email to ${options.toEmail}: ${err?.message}`);
      return { success: false, error: err?.message };
    }
  }

  async verifyConnection(): Promise<{ success: boolean; message: string; host?: string; error?: string }> {
    const host = process.env.SMTP_HOST || 'smtp.gmail.com';
    const user = process.env.SMTP_USER || 'int.it@steradiancapital.com';
    const isGoogle = host.includes('gmail') || host.includes('google');
    const transporter = this.getTransporter();
    try {
      await transporter.verify();
      this.logger.log(`SMTP connection verified successfully on ${host} ✓`);
      return { success: true, message: `Connected and authenticated successfully to ${host} as ${user}`, host };
    } catch (err: any) {
      this.logger.warn(`SMTP verification failed on ${host}: ${err?.message}`);
      const isAuthError =
        err?.responseCode === 535 ||
        err?.message?.includes('535') ||
        err?.code === 'EAUTH' ||
        err?.message?.includes('BadCredentials') ||
        err?.message?.includes('Username and Password not accepted');

      const message = isAuthError
        ? isGoogle
          ? `Google Workspace rejected login for ${user}. Google requires a 16-character App Password from https://myaccount.google.com/apppasswords (set in backend/.env as SMTP_PASS) or configuring SMTP Relay in admin.google.com.`
          : `Mail server rejected SMTP Authentication (535). Verify credentials or generate an App Password for ${user}.`
        : err?.message;

      return {
        success: false,
        message,
        host,
        error: err?.message,
      };
    }
  }

  async sendTestEmail(toEmail: string): Promise<{ success: boolean; message: string; messageId?: string; error?: string }> {
    const host = process.env.SMTP_HOST || 'smtp.gmail.com';
    const user = process.env.SMTP_USER || 'int.it@steradiancapital.com';
    const transporter = this.getTransporter();
    try {
      const info = await transporter.sendMail({
        from: this.fromAddress,
        to: toEmail,
        subject: 'NEXUS ITSM — SMTP Test Notification',
        text: `This is a live test email from your ITSM Platform (${host} via ${user}) sent at ${new Date().toISOString()}.`,
        html: `<div style="font-family:Arial,sans-serif;padding:20px;border:1px solid #e2e8f0;border-radius:10px;max-width:520px;"><h2 style="margin:0 0 8px;color:#0f172a;">SMTP Connection Verified</h2><p style="color:#475569;font-size:14px;">This test email confirms your mail server configuration (<strong>${host}</strong> via <strong>${user}</strong>) is working properly.</p><p style="color:#94a3b8;font-size:12px;">Timestamp: ${new Date().toISOString()}</p></div>`,
      });
      return {
        success: true,
        message: `Test email sent successfully to ${toEmail}`,
        messageId: info.messageId,
      };
    } catch (err: any) {
      return {
        success: false,
        message: err?.message || 'Failed to send test email.',
        error: err?.message,
      };
    }
  }
}
