
import { useMemo, useState } from 'react';
import { Upload, Send, FileCode, Users, Eye } from 'lucide-react';
import classes from './Mailing.module.css';

type Recipient = Record<string, string>;
type AttachmentFile = {
    file: File;
    id: string;
};
type SendResult = {
    sent: number;
    failed: number;
    results: {
        email: string | null;
        success: boolean;
        error?: string;
    }[];
};

function parseCSV(text: string): string[][] {
    const rows: string[][] = [];
    let row: string[] = [];
    let cell = '';
    let inQuotes = false;

    for (let i = 0; i < text.length; i++) {
        const char = text[i];
        const next = text[i + 1];

        if (char === '"' && inQuotes && next === '"') {
            cell += '"';
            i++;
        } else if (char === '"') {
            inQuotes = !inQuotes;
        } else if (char === ',' && !inQuotes) {
            row.push(cell);
            cell = '';
        } else if ((char === '\n' || char === '\r') && !inQuotes) {
            if (char === '\r' && next === '\n') i++;

            row.push(cell);

            if (row.some(value => value.trim() !== '')) {
                rows.push(row);
            }

            row = [];
            cell = '';
        } else {
            cell += char;
        }
    }

    row.push(cell);

    if (row.some(value => value.trim() !== '')) {
        rows.push(row);
    }

    return rows;
}

function escapeHTML(value: string): string {
    return value
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&#39;');
}

function personalize(
    template: string,
    recipient: Recipient
): string {
    return template.replace(
        /\{\{\s*([^}]+?)\s*\}\}/g,
        (_, key: string) => {
            const value = recipient[key.trim().toLowerCase()];

            return escapeHTML(value ?? '');
        }
    );
}

type MailingProps = {
    password: string;
};

export default function Mailing({ password }: MailingProps) {
    const [html, setHtml] = useState('');
    const [htmlFileName, setHtmlFileName] = useState('');
    const [recipients, setRecipients] = useState<Recipient[]>([]);
    const [csvFileName, setCsvFileName] = useState('');
    const [subject, setSubject] = useState('');
    const [previewIndex, setPreviewIndex] = useState(0);

    const [senderName, setSenderName] = useState('Greydot');
    const [senderEmail, setSenderEmail] = useState('noreply@greydot.dk');

    const [sending, setSending] = useState(false);
    const [sendResult, setSendResult] = useState<SendResult | null>(null);
    const [sendError, setSendError] = useState('');
    const [attachments, setAttachments] = useState<AttachmentFile[]>([]);

    const previewRecipient = recipients[previewIndex];

    const previewHTML = useMemo(() => {
        if (!html || !previewRecipient) return '';

        return personalize(html, previewRecipient);
    }, [html, previewRecipient]);

    function handleHTMLUpload(
        e: React.ChangeEvent<HTMLInputElement>
    ) {
        const file = e.target.files?.[0];
        if (!file) return;

        const reader = new FileReader();

        reader.onload = () => {
            setHtml(String(reader.result || ''));
            setHtmlFileName(file.name);
            setSendResult(null);
            setSendError('');
        };

        reader.readAsText(file, 'UTF-8');
    }

    function handleCSVUpload(
        e: React.ChangeEvent<HTMLInputElement>
    ) {
        const file = e.target.files?.[0];
        if (!file) return;

        const reader = new FileReader();

        reader.onload = () => {
            const content = String(reader.result || '')
                .replace(/^\uFEFF/, '');

            const rows = parseCSV(content);

            if (rows.length < 2) {
                alert('CSV must contain a header and at least one recipient.');
                return;
            }

            const headers = rows[0].map(header =>
                header.trim().toLowerCase()
            );

            const emailIndex = headers.indexOf('email');

            if (emailIndex === -1) {
                alert('CSV must contain a column named email.');
                return;
            }

            const data: Recipient[] = rows
                .slice(1)
                .map(row => {
                    const recipient: Recipient = {};

                    headers.forEach((header, index) => {
                        recipient[header] = (row[index] ?? '').trim();
                    });

                    return recipient;
                })
                .filter(recipient =>
                    /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(
                        recipient.email || ''
                    )
                );

            const uniqueRecipients = Array.from(
                new Map(
                    data.map(recipient => [
                        recipient.email.toLowerCase(),
                        recipient,
                    ])
                ).values()
            );

            setRecipients(uniqueRecipients);
            setCsvFileName(file.name);
            setPreviewIndex(0);
            setSendResult(null);
            setSendError('');
        };

        reader.readAsText(file, 'UTF-8');
    }

    function handleAttachmentUpload(
        e: React.ChangeEvent<HTMLInputElement>
    ) {
        const files = Array.from(e.target.files ?? []);
    
        if (!files.length) return;
    
        const totalSize = [...attachments.map(item => item.file), ...files]
            .reduce((total, file) => total + file.size, 0);
    
        if (totalSize > 3 * 1024 * 1024) {
            alert('Total attachment size must not exceed 3 MB.');
            e.target.value = '';
            return;
        }
    
        setAttachments(prev => [
            ...prev,
            ...files.map(file => ({
                file,
                id: `${file.name}-${file.size}-${file.lastModified}`,
            })).filter(
                item => !prev.some(existing => existing.id === item.id)
            ),
        ]);
    
        e.target.value = '';
    }
    
    function removeAttachment(id: string) {
        setAttachments(prev => prev.filter(item => item.id !== id));
    }
    
    function fileToBase64(file: File): Promise<string> {
        return new Promise((resolve, reject) => {
            const reader = new FileReader();
    
            reader.onload = () => {
                const result = String(reader.result || '');
                resolve(result.split(',')[1] || '');
            };
    
            reader.onerror = () => reject(new Error(`Could not read ${file.name}`));
    
            reader.readAsDataURL(file);
        });
    }

    async function handleSendCampaign() {
        if (!html || !subject.trim() || !recipients.length) {
            return;
        }

        if (!password.trim()) {
            setSendError('Please enter the mailing password.');
            return;
        }

        if (!senderName.trim() || !senderEmail.trim()) {
            setSendError('Please enter sender information.');
            return;
        }

        if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(senderEmail.trim())) {
            setSendError('Sender email must use the greydot.dk domain.');
            return;
        }

        if (recipients.length > 50) {
            setSendError('Maximum 50 recipients per campaign.');
            return;
        }

        const confirmed = window.confirm(
            `Send this campaign to ${recipients.length} recipients?`
        );

        if (!confirmed) return;

        setSending(true);
        setSendResult(null);
        setSendError('');

        try {
            const encodedAttachments = await Promise.all(
                attachments.map(async ({ file }) => ({
                    filename: file.name,
                    content: await fileToBase64(file),
                }))
            );
            const response = await fetch('/api/mailing/send', {
                method: 'POST',
                headers: {
                    'Content-Type': 'application/json',
                    'x-mailing-password': password,
                },
                body: JSON.stringify({
                    subject,
                    html,
                    recipients,
                    senderName,
                    senderEmail,
                    attachments: encodedAttachments,
                }),
            });
            
            const responseText = await response.text();
            
            let data;
            
            try {
                data = responseText ? JSON.parse(responseText) : {};
            } catch {
                throw new Error(
                    `Server returned invalid response (${response.status}): ${responseText.slice(0, 300)}`
                );
            }
            
            if (!response.ok) {
                throw new Error(data.error || `Request failed (${response.status})`);
            }
            
            if (!data.sent && data.sent !== 0) {
                throw new Error('Unexpected server response.');
            }
            
            setSendResult(data);
        } catch (error) {
            setSendError(
                error instanceof Error
                    ? error.message
                    : 'Something went wrong.'
            );
        } finally {
            setSending(false);
        }
    }

    return (
        <main className={classes.page}>
            <div className={classes.container}>
                <header className={classes.header}>
                    <span className={classes.eyebrow}>
                        GREYDOT · INTERNAL
                    </span>

                    <h1>Email campaign</h1>

                    <p>
                        Upload your HTML template and recipient list.
                    </p>
                </header>

                <section className={classes.card}>
                    <label className={classes.label}>
                        HTML template
                    </label>

                    <label className={classes.upload}>
                        <FileCode size={24} />

                        <span>
                            {htmlFileName || 'Upload HTML file'}
                        </span>

                        <small>
                            Select your email template
                        </small>

                        <input
                            type="file"
                            accept=".html,.htm"
                            onChange={handleHTMLUpload}
                        />
                    </label>
                </section>

                <section className={classes.card}>
                    <label className={classes.label}>
                        Recipients
                    </label>

                    <label className={classes.upload}>
                        <Upload size={24} />

                        <span>
                            {csvFileName || 'Upload CSV file'}
                        </span>

                        <small>
                            CSV must contain an email column
                        </small>

                        <input
                            type="file"
                            accept=".csv,.txt"
                            onChange={handleCSVUpload}
                        />
                    </label>

                    {recipients.length > 0 && (
                        <div className={classes.recipientInfo}>
                            <Users size={18} />

                            <span>
                                {recipients.length} recipients
                            </span>
                        </div>
                    )}
                </section>

                <section className={classes.card}>
                    <label
                        className={classes.label}
                        htmlFor="senderName"
                    >
                        Sender name
                    </label>

                    <input
                        id="senderName"
                        className={classes.input}
                        value={senderName}
                        onChange={e => setSenderName(e.target.value)}
                        placeholder="Greydot"
                    />

                    <label
                        className={classes.label}
                        htmlFor="senderEmail"
                        style={{ marginTop: '20px' }}
                    >
                        Sender email
                    </label>

                    <input
                        id="senderEmail"
                        className={classes.input}
                        type="email"
                        value={senderEmail}
                        onChange={e => setSenderEmail(e.target.value)}
                        placeholder="noreply@greydot.dk"
                    />
                </section>

                <section className={classes.card}>
                    <label
                        className={classes.label}
                        htmlFor="subject"
                    >
                        Subject
                    </label>

                    <input
                        id="subject"
                        className={classes.input}
                        value={subject}
                        onChange={e => setSubject(e.target.value)}
                        placeholder="Email subject"
                    />
                </section>
                
                <section className={classes.card}>
                    <label className={classes.label}>
                        Attachments
                    </label>

                    <label className={classes.upload}>
                        <Upload size={24} />

                        <span>Attach files</span>

                        <small>
                            Maximum total size: 5 MB
                        </small>

                        <input
                            type="file"
                            multiple
                            onChange={handleAttachmentUpload}
                        />
                    </label>

                    {attachments.length > 0 && (
                        <div style={{ marginTop: '20px' }}>
                            {attachments.map(({ file, id }) => (
                                <div
                                    key={id}
                                    style={{
                                        display: 'flex',
                                        justifyContent: 'space-between',
                                        alignItems: 'center',
                                        gap: '12px',
                                        padding: '12px 0',
                                        borderBottom: '1px solid var(--border)',
                                    }}
                                >
                                    <div style={{ minWidth: 0 }}>
                                        <div style={{ overflowWrap: 'anywhere' }}>
                                            {file.name}
                                        </div>

                                        <small>
                                            {(file.size / 1024).toFixed(1)} KB
                                        </small>
                                    </div>

                                    <button
                                        type="button"
                                        onClick={() => removeAttachment(id)}
                                        style={{
                                            border: 'none',
                                            background: 'none',
                                            cursor: 'pointer',
                                        }}
                                    >
                                        Remove
                                    </button>
                                </div>
                            ))}
                        </div>
                    )}
                </section>

                {recipients.length > 0 && html && (
                    <section className={classes.previewCard}>
                        <div className={classes.previewHeader}>
                            <div>
                                <label className={classes.label}>
                                    <Eye size={16} />
                                    Preview
                                </label>

                                <span className={classes.previewEmail}>
                                    {previewRecipient?.email}
                                </span>
                            </div>

                            <select
                                className={classes.select}
                                value={previewIndex}
                                onChange={e =>
                                    setPreviewIndex(Number(e.target.value))
                                }
                            >
                                {recipients.map((recipient, index) => (
                                    <option
                                        key={recipient.email}
                                        value={index}
                                    >
                                        {recipient.name
                                            ? `${recipient.name} (${recipient.email})`
                                            : recipient.email}
                                    </option>
                                ))}
                            </select>
                        </div>

                        <div className={classes.previewFrame}>
                            <iframe
                                title="Email preview"
                                srcDoc={previewHTML}
                                sandbox=""
                            />
                        </div>
                    </section>
                )}

                {sendError && (
                    <div
                        role="alert"
                        style={{
                            padding: '16px',
                            borderRadius: '8px',
                            background: '#FCE8E6',
                            color: '#B42318',
                            marginTop: '20px',
                        }}
                    >
                        {sendError}
                    </div>
                )}

                {sendResult && (
                    <section
                        style={{
                            padding: '20px',
                            borderRadius: '8px',
                            background: sendResult.failed
                                ? '#FFF4E5'
                                : '#E8F5E9',
                            marginTop: '20px',
                        }}
                    >
                        <strong>Campaign completed</strong>

                        <p>
                            Successfully sent: {sendResult.sent}
                        </p>

                        <p>
                            Failed: {sendResult.failed}
                        </p>

                        {sendResult.failed > 0 && (
                            <details style={{ marginTop: '12px' }}>
                                <summary>View failed emails</summary>

                                <ul>
                                    {sendResult.results
                                        .filter(result => !result.success)
                                        .map((result, index) => (
                                            <li key={index}>
                                                {result.email || 'Unknown'} —{' '}
                                                {result.error || 'Failed'}
                                            </li>
                                        ))}
                                </ul>
                            </details>
                        )}
                    </section>
                )}

                <div className={classes.footer}>
                    <div className={classes.summary}>
                        <Users size={18} />

                        <span>
                            {recipients.length} recipients
                        </span>
                    </div>

                    <div className={classes.actions}>
                        <button
                            className={classes.sendButton}
                            onClick={handleSendCampaign}
                            disabled={
                                sending ||
                                !html ||
                                !subject.trim() ||
                                !recipients.length ||
                                !senderName.trim() ||
                                !senderEmail.trim()
                            }
                        >
                            <Send size={18} />
                            {sending
                                ? 'Sending...'
                                : 'Send campaign'}
                        </button>
                    </div>
                </div>
            </div>
        </main>
    );
}
