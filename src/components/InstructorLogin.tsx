import { useState } from 'react';
import { Eye, EyeOff, Lock } from 'lucide-react';
import { instructorLogin } from '../api.ts';

interface InstructorLoginProps {
  onAuthenticated: () => void;
}

export function InstructorLogin({ onAuthenticated }: InstructorLoginProps) {
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState('');
  const [submitting, setSubmitting] = useState(false);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError('');
    setSubmitting(true);
    try {
      await instructorLogin(password);
      setPassword('');
      onAuthenticated();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to sign in.');
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <section className="max-w-md mx-auto bg-white border border-slate-200 rounded-lg p-6 sm:p-8 my-6">
      <div className="space-y-2 mb-6">
        <div className="w-10 h-10 rounded-md bg-slate-100 border border-slate-200 flex items-center justify-center text-slate-700 mb-3">
          <Lock className="w-5 h-5" aria-hidden="true" />
        </div>
        <h2 className="text-lg font-semibold text-slate-900">
          Instructor Console Locked
        </h2>
        <p className="text-sm text-slate-600">
          Enter the instructor password to review pair requests, manage assignments, and view the
          class progress dashboard.
        </p>
      </div>

      {error && (
        <div
          role="alert"
          className="mb-4 bg-red-50 border border-red-200 text-red-800 text-xs px-3.5 py-2.5 rounded-md"
        >
          {error}
        </div>
      )}

      <form onSubmit={handleSubmit} className="space-y-4">
        <div>
          <label
            htmlFor="instructor-password-input"
            className="block text-sm font-medium text-slate-700 mb-1"
          >
            Instructor Password
          </label>
          <div className="relative">
            <input
              id="instructor-password-input"
              type={showPassword ? 'text' : 'password'}
              required
              autoComplete="current-password"
              placeholder="Enter password..."
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              className="w-full h-10 pl-3 pr-10 text-sm bg-white border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-600"
            />
            <button
              type="button"
              onClick={() => setShowPassword((v) => !v)}
              aria-label={showPassword ? 'Hide password' : 'Show password'}
              className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 text-slate-400 hover:text-slate-600 cursor-pointer"
            >
              {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
            </button>
          </div>
        </div>

        <button
          type="submit"
          disabled={submitting}
          className="w-full h-10 px-4 text-sm font-medium text-white bg-slate-900 rounded-md hover:bg-slate-800 disabled:opacity-50 transition-colors cursor-pointer"
        >
          {submitting ? 'Verifying...' : 'Unlock Instructor Console'}
        </button>
      </form>
    </section>
  );
}
