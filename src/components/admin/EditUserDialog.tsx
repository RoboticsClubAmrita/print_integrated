import { useState } from 'react';
import { Edit3, Loader2, Save } from 'lucide-react';
import { userService } from '../../services/api';
import { Dialog, ErrorNote, Field, apiError } from './ui';

/** Matches the server's own minimum (utils/userEdits.js). */
export const MIN_PASSWORD_LENGTH = 4;

export const USER_ROLES = ['STUDENT', 'FACULTY', 'ADMIN', 'SUPER_ADMIN'];

const ACCESS_FLAGS = [
    { key: 'isActive', label: 'Active', hint: 'Off: the account is closed and cannot sign in.' },
    { key: 'isBlocked', label: 'Blocked', hint: 'On: cannot sign in or place orders.' },
    { key: 'isVerified', label: 'Email verified', hint: 'Off: cannot sign in.' },
] as const;

const detailsOf = (user: any) => ({
    name: user.name || '',
    collegeId: user.collegeId || '',
    email: user.email || '',
    phone: user.phone || '',
    role: user.role || 'STUDENT',
    isActive: user.isActive !== false,
    isBlocked: !!user.isBlocked,
    isVerified: !!user.isVerified,
});

type Details = ReturnType<typeof detailsOf>;

/** Every detail of one account. Only what actually changed is sent. */
export function EditUserDialog({
    user,
    onClose,
    onSaved,
}: {
    user: any;
    onClose: () => void;
    onSaved: () => void;
}) {
    const original = detailsOf(user);
    const [form, setForm] = useState<Details>(original);
    const [password, setPassword] = useState('');
    const [saving, setSaving] = useState(false);
    const [error, setError] = useState<string | null>(null);

    const set = (patch: Partial<Details>) => setForm((current) => ({ ...current, ...patch }));

    const changes = Object.fromEntries(
        (Object.keys(original) as (keyof Details)[])
            .filter((key) => form[key] !== original[key])
            .map((key) => [key, form[key]]),
    );
    const hasChanges = Object.keys(changes).length > 0 || password !== '';

    const save = async (e: React.FormEvent) => {
        e.preventDefault();
        if (password && password.length < MIN_PASSWORD_LENGTH) {
            setError(`Password must be at least ${MIN_PASSWORD_LENGTH} characters`);
            return;
        }
        setError(null);
        setSaving(true);
        try {
            await userService.edit({ userId: user._id, ...changes, ...(password ? { password } : {}) });
            onSaved();
        } catch (err) {
            setError(apiError(err, 'Could not save those changes.'));
            setSaving(false);
        }
    };

    return (
        <Dialog title="Edit user" icon={Edit3} meta={user.email} onClose={onClose} closeDisabled={saving} width="max-w-lg">
            <form onSubmit={save} noValidate className="space-y-3.5">
                {error && <ErrorNote onDismiss={() => setError(null)}>{error}</ErrorNote>}
                <div className="grid gap-3 sm:grid-cols-2">
                    <Field label="Full name">
                        <input value={form.name} onChange={(e) => set({ name: e.target.value })} className="ctl" />
                    </Field>
                    <Field label="College ID">
                        <input value={form.collegeId} onChange={(e) => set({ collegeId: e.target.value })} className="ctl" />
                    </Field>
                </div>
                <Field label="Email" hint="Codes and password resets go here. Changes apply without a verification code.">
                    <input type="email" value={form.email} onChange={(e) => set({ email: e.target.value })} className="ctl" />
                </Field>
                <div className="grid gap-3 sm:grid-cols-2">
                    <Field label="Phone">
                        <input type="tel" value={form.phone} onChange={(e) => set({ phone: e.target.value })} className="ctl" />
                    </Field>
                    <Field label="Role">
                        <select value={form.role} onChange={(e) => set({ role: e.target.value })} className="ctl pr-8">
                            {USER_ROLES.map((role) => (
                                <option key={role} value={role}>{role.replace(/_/g, ' ')}</option>
                            ))}
                        </select>
                    </Field>
                </div>
                <Field label="New password" hint="Leave blank to keep the current one. Setting one signs the user out everywhere.">
                    <input
                        type="password"
                        autoComplete="new-password"
                        value={password}
                        onChange={(e) => setPassword(e.target.value)}
                        className="ctl"
                    />
                </Field>
                <fieldset>
                    <legend className="f-label">Account access</legend>
                    <div className="well space-y-3 rounded-[12px] p-3.5">
                        {ACCESS_FLAGS.map(({ key, label, hint }) => (
                            <label key={key} className="flex cursor-pointer items-start gap-3">
                                <input
                                    type="checkbox"
                                    checked={form[key]}
                                    onChange={(e) => set({ [key]: e.target.checked })}
                                    className="mt-0.5 size-4 shrink-0"
                                />
                                <span>
                                    <span className="block text-[13px] font-semibold text-text">{label}</span>
                                    <span className="block text-[11.5px] text-text-muted">{hint}</span>
                                </span>
                            </label>
                        ))}
                    </div>
                </fieldset>
                <button type="submit" disabled={saving || !hasChanges} className="press-btn w-full">
                    {saving ? <Loader2 size={15} className="animate-spin" /> : <Save size={15} />} Save changes
                </button>
            </form>
        </Dialog>
    );
}
