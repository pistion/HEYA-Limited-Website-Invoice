import sgMail from '@sendgrid/mail';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const SENDGRID_API_KEY = process.env.SENDGRID_API_KEY;
if (SENDGRID_API_KEY) {
  sgMail.setApiKey(SENDGRID_API_KEY);
}

const EMAIL_FROM = process.env.EMAIL_FROM || 'info@heyapng.com';
const EMAIL_TO_INTERNAL = process.env.EMAIL_TO_INTERNAL || 'info@heyapng.com';
const LOGO_URL = process.env.LOGO_URL || process.env.BANNER_IMAGE_URL || process.env.BANNER_URL || '';
const BANNER_URL = process.env.BANNER_URL || process.env.BANNER_IMAGE_URL || LOGO_URL || '';

const escapeHtml = (value) => String(value ?? 'N/A')
  .replace(/&/g, '&amp;')
  .replace(/</g, '&lt;')
  .replace(/>/g, '&gt;')
  .replace(/"/g, '&quot;')
  .replace(/'/g, '&#39;')
  .replace(/\n/g, '<br>');

const loadTemplate = (templateName, data) => {
  try {
    const templatePath = path.join(__dirname, '..', 'email-templates', `${templateName}.html`);
    let template = fs.readFileSync(templatePath, 'utf8');

    for (const [key, value] of Object.entries(data)) {
      const placeholder = new RegExp(`{{${key}}}`, 'g');
      template = template.replace(placeholder, escapeHtml(value));
    }

    // Keep SendGrid unsubscribe tags for marketing sends; replace them for transactional sends.
    template = template.replace(/{{{unsubscribe}}}/g, '#');
    template = template.replace(/{{{unsubscribe_preferences}}}/g, '#');

    return template;
  } catch (error) {
    console.error(`Error loading template ${templateName}:`, error);
    return `<p>Error loading email content. Request ID: ${escapeHtml(data.request_id)}</p>`;
  }
};

/**
 * Sends internal notification and customer acknowledgment emails.
 * @param {Object} formData - The data submitted via the form.
 * @param {string} type - 'contact' or 'vacancy'.
 */
export const sendEnquiryEmails = async (formData, type = 'contact') => {
  if (!SENDGRID_API_KEY) {
    console.warn('SENDGRID_API_KEY is not set. Skipping email sending.');
    return;
  }

  if (!formData?.email) {
    console.warn('No customer email supplied. Skipping email sending.');
    return;
  }

  const requestId = formData.id || 'N/A';
  const submittedAt = new Date().toLocaleString('en-PG', { timeZone: 'Pacific/Port_Moresby' });

  const internalData = {
    request_id: requestId,
    submitted_at: submittedAt,
    form_type: type === 'contact' ? 'General Contact Enquiry' : 'Vacancy / Hiring Enquiry',
    company_name: formData.companyName || 'N/A',
    contact_name: formData.fullName || 'N/A',
    contact_email: formData.email || 'N/A',
    contact_phone: formData.phone || 'N/A',
    requested_service: type === 'contact' ? (formData.serviceNeeded || 'General Support') : (formData.jobTitle || 'Recruitment Services'),
    hiring_need: type === 'vacancy' ? (formData.industry || 'N/A') : (formData.serviceNeeded || 'N/A'),
    number_of_roles: formData.numberOfVacancies || 'N/A',
    timeline: type === 'contact' ? 'To be confirmed' : (formData.employmentType || 'N/A'),
    budget: formData.packageInterest || 'N/A',
    message: formData.message || 'N/A',
    consent_status: 'Submitted via website form',
    logo_url: LOGO_URL,
    banner_url: BANNER_URL,
    banner_image_url: BANNER_URL
  };

  const customerData = {
    contact_name: formData.fullName || 'Valued Customer',
    request_id: requestId,
    company_name: formData.companyName || 'N/A',
    requested_service: internalData.requested_service,
    timeline: internalData.timeline,
    submitted_at: submittedAt,
    logo_url: LOGO_URL,
    banner_url: BANNER_URL,
    banner_image_url: BANNER_URL
  };

  const internalHtml = loadTemplate('internal-notification', internalData);
  const customerHtml = loadTemplate('customer-acknowledgment', customerData);

  const messages = [
    {
      to: EMAIL_TO_INTERNAL,
      from: { email: EMAIL_FROM, name: 'HEYA TalentCore Website' },
      replyTo: formData.email,
      subject: `[New Request] ${internalData.requested_service} - ${internalData.company_name}`,
      html: internalHtml
    },
    {
      to: formData.email,
      from: { email: EMAIL_FROM, name: 'HEYA TalentCore' },
      replyTo: EMAIL_TO_INTERNAL,
      subject: 'We received your request - Heya TalentCore',
      html: customerHtml
    }
  ];

  try {
    await sgMail.send(messages);
    console.log(`[SendGrid] Emails successfully sent for Request ID: ${requestId}`);
  } catch (error) {
    console.error('[SendGrid] Error sending emails:', error);
    if (error.response) {
      console.error(error.response.body);
    }
  }
};
