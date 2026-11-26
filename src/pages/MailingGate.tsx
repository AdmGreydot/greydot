
import { useState } from 'react';
import Mailing from './Mailing';
import classes from './Mailing.module.css';

export default function MailingGate() {
    const [password, setPassword] = useState('');
    const [authenticated, setAuthenticated] = useState(false);
    const [error, setError] = useState('');

    function handleLogin(e: React.FormEvent) {
        e.preventDefault();

        if (!password.trim()) {
            setError('Please enter the password.');
            return;
        }

        setAuthenticated(true);
        setError('');
    }

    if (authenticated) {
        return <Mailing password={password} />;
    }

    return (
        <main className={classes.page}>
            <div className={classes.container}>
                <header className={classes.header}>
                    <span className={classes.eyebrow}>
                        GREYDOT · INTERNAL
                    </span>

                    <h1>Email campaign</h1>

                    <p>Please enter the password to continue.</p>
                </header>

                <section className={classes.card}>
                    <form onSubmit={handleLogin}>
                        <label
                            className={classes.label}
                            htmlFor="mailingPassword"
                        >
                            Password
                        </label>

                        <input
                            id="mailingPassword"
                            className={classes.input}
                            type="password"
                            value={password}
                            onChange={e => setPassword(e.target.value)}
                            placeholder="Enter password"
                            autoComplete="current-password"
                        />

                        {error && (
                            <p style={{ color: '#B42318' }}>
                                {error}
                            </p>
                        )}

                        <button
                            className={classes.sendButton}
                            type="submit"
                            style={{ marginTop: '20px' }}
                        >
                            Login
                        </button>
                    </form>
                </section>
            </div>
        </main>
    );
}
