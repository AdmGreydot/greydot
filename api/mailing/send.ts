import { Resend } from "resend";

const resend = new Resend(process.env.RESEND_API_KEY);

const MAX_RECIPIENTS = 50;

function escapeHTML(value: string) {
    return value
        .replace(/&/g, "&amp;")
        .replace(/</g, "&lt;")
        .replace(/>/g, "&gt;")
        .replace(/"/g, "&quot;")
        .replace(/'/g, "&#39;");
}

function personalize(template: string, recipient: Record<string, string>) {
    return template.replace(/\{\{\s*([^}]+?)\s*\}\}/g, (_, key) => {
        const value = recipient[key.trim().toLowerCase()] ?? "";
        return escapeHTML(value);
    });
}

export default async function handler(req: any, res: any) {
    if (req.method !== "POST") {
        return res.status(405).json({ error: "Method not allowed" });
    }

    const password = req.headers["x-mailing-password"];

    if (!process.env.MAILING_PASSWORD || password !== process.env.MAILING_PASSWORD) {
        return res.status(401).json({ error: "Unauthorized" });
    }

    if (!process.env.RESEND_API_KEY) {
        return res.status(500).json({ error: "Resend API key is missing" });
    }

    const { subject, html, recipients, senderName, senderEmail, attachments } = req.body ?? {};

    if (
        typeof subject !== "string" ||
        !subject.trim() ||
        typeof html !== "string" ||
        !html.trim() ||
        !Array.isArray(recipients)
    ) {
        return res.status(400).json({ error: "Invalid request data" });
    }

    if (html.length > 500_000) {
        return res.status(400).json({ error: "HTML template is too large" });
    }

    if (recipients.length === 0 || recipients.length > MAX_RECIPIENTS) {
        return res.status(400).json({
            error: `Campaign must contain between 1 and ${MAX_RECIPIENTS} recipients`,
        });
    }
    if (
        typeof senderName !== "string" ||
        !senderName.trim() ||
        typeof senderEmail !== "string" ||
        !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(senderEmail.trim())
    ) {
        return res.status(400).json({ error: "Invalid sender information" });
    }
    if (attachments !== undefined && !Array.isArray(attachments)) {
        return res.status(400).json({ error: "Invalid attachments" });
    }
    
    if (attachments && attachments.length > 10) {
        return res.status(400).json({ error: "Maximum 10 attachments" });
    }
    
    const validAttachments = (attachments ?? []).map((attachment: any) => {
        if (
            typeof attachment?.filename !== 'string' ||
            typeof attachment?.content !== 'string' ||
            attachment.filename.length > 255 ||
            !/^[A-Za-z0-9+/]*={0,2}$/.test(attachment.content) ||
            attachment.content.length % 4 !== 0
        ) {
            return null;
        }
    
        return {
            filename: attachment.filename.replace(/[^\w.-]/g, '_'),
            content: attachment.content,
        };
    });
    
    if (validAttachments.some((attachment: { filename: string; content: string } | null) => attachment === null)) {
        return res.status(400).json({ error: "Invalid attachment data" });
    }
    
    const totalAttachmentSize = validAttachments.reduce(
        (total: number, attachment: any) =>
            total + Math.floor(attachment.content.length * 3 / 4),
        0
    );
    
    if (totalAttachmentSize > 5 * 1024 * 1024) {
        return res.status(400).json({
            error: "Total attachment size must not exceed 3 MB",
        });
    }

    const results = [];
    let sent = 0;
    let failed = 0;

    for (const recipient of recipients) {
        const email = recipient?.email?.trim();

        if (
            typeof email !== "string" ||
            !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)
        ) {
            failed++;
            results.push({ email: email || null, success: false, error: "Invalid email" });
            continue;
        }

        try {
            const personalizedHTML = personalize(html, recipient);
            const personalizedSubject = personalize(subject, recipient);

            const result = await resend.emails.send({
                from: `${senderName.trim()} <${senderEmail.trim()}>`,
                to: email,
                subject: personalizedSubject,
                html: personalizedHTML,
                attachments: validAttachments.map((attachment: any) => ({
                    filename: attachment.filename,
                    content: attachment.content,
                })),
            });

            if (result.error) {
                failed++;
                results.push({ email, success: false, error: result.error.message });
            } else {
                sent++;
                results.push({ email, success: true });
            }
        } catch (error: any) {
            failed++;
            results.push({
                email,
                success: false,
                error: error?.message || "Sending failed",
            });
        }
    }

    return res.status(200).json({
        sent,
        failed,
        results,
    });
}