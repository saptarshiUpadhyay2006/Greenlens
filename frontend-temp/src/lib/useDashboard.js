'use client';
import { useCallback, useEffect, useState } from 'react';
import { useAuth, useUser } from '@clerk/nextjs';
import { apiFetch } from './api.js';

/**
 * Loads the signed-in user's dashboard from the gateway (everything comes from stored records).
 * Returns { data, loading, error, reload }. There is no local fallback: when the server cannot be
 * reached the UI shows an error instead of made-up numbers.
 */
export function useDashboard() {
  const { getToken } = useAuth();
  const { isLoaded, isSignedIn, user } = useUser();
  const [state, setState] = useState({ data: null, loading: true, error: '' });

  const load = useCallback(async () => {
    if (!isLoaded || !isSignedIn || !user) return;
    setState((s) => ({ ...s, loading: true, error: '' }));
    try {
      // Make sure the account row exists (idempotent), then read the dashboard.
      await apiFetch(getToken, '/users/sync', {
        method: 'POST',
        json: {
          email: user.primaryEmailAddress?.emailAddress,
          fullName: user.fullName || `${user.firstName || ''} ${user.lastName || ''}`.trim(),
          avatarUrl: user.imageUrl,
        },
      });
      const data = await apiFetch(getToken, '/users/dashboard');
      setState({ data, loading: false, error: '' });
    } catch (err) {
      setState({ data: null, loading: false, error: err.message });
    }
  }, [getToken, isLoaded, isSignedIn, user]);

  useEffect(() => {
    load();
  }, [load]);

  return { ...state, reload: load };
}
