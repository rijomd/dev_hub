import { useState } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { gqlRequest } from '../utils/gql-client';
import { CREATED_BY } from '../utils/authConstants';
import {
  LIST_ORGANIZATIONS_QUERY,
  REQUEST_JOIN_ORG_MUTATION,
  LIST_MY_JOIN_REQUESTS_QUERY,
} from './query';

type Org = { id: number; name: string; email: string };

type JoinRequest = {
  id: number;
  developerId: number;
  organizationId: number;
  status: string;
  message?: string;
  createdAt: string;
  updatedAt: string;
  organization?: {
    id: number;
    name: string;
    email: string;
  };
};

type SubTab = 'all' | 'joined' | 'pending' | 'rejected';

const Spinner = () => (
  <div className="flex justify-center py-12">
    <div className="w-6 h-6 border-2 border-emerald-500 border-t-transparent rounded-full animate-spin" />
  </div>
);

const formatDate = (dateString?: string) => {
  if (!dateString) return '';
  const date = new Date(dateString);
  return date.toLocaleDateString(undefined, {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
  });
};

export function OrganizationsTab() {
  const qc = useQueryClient();
  const createdBy = localStorage.getItem(CREATED_BY);
  const isOrgCreated = createdBy !== null && createdBy !== '';
  const [subTab, setSubTab] = useState<SubTab>('all');
  const [selected, setSelected] = useState<number[]>([]);
  const [success, setSuccess] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const { data: orgsData, isLoading: orgsLoading } = useQuery({
    queryKey: ['listOrganizations'],
    queryFn: () => gqlRequest<{ listOrganizations: Org[] }>(LIST_ORGANIZATIONS_QUERY),
    enabled: !isOrgCreated,
  });

  const { data: requestsData, isLoading: requestsLoading } = useQuery({
    queryKey: ['listMyJoinRequests'],
    queryFn: () => gqlRequest<{ listMyJoinRequests: JoinRequest[] }>(LIST_MY_JOIN_REQUESTS_QUERY),
    enabled: !isOrgCreated,
  });

  const organizations: Org[] = orgsData?.listOrganizations || [];
  const myRequests: JoinRequest[] = requestsData?.listMyJoinRequests || [];

  // Map orgId -> JoinRequest (prioritizing APPROVED > PENDING > REJECTED > REMOVED)
  const requestByOrgId = new Map<number, JoinRequest>();
  const statusPriority: Record<string, number> = { APPROVED: 4, PENDING: 3, REJECTED: 2, REMOVED: 1 };
  for (const req of myRequests) {
    const existing = requestByOrgId.get(req.organizationId);
    if (!existing) {
      requestByOrgId.set(req.organizationId, req);
    } else {
      const existingScore = statusPriority[existing.status?.toUpperCase()] || 0;
      const currentScore = statusPriority[req.status?.toUpperCase()] || 0;
      if (currentScore > existingScore) {
        requestByOrgId.set(req.organizationId, req);
      }
    }
  }

  const joinedRequests = myRequests.filter((r) => r.status?.toUpperCase() === 'APPROVED');
  const pendingRequests = myRequests.filter((r) => r.status?.toUpperCase() === 'PENDING');
  const rejectedRequests = myRequests.filter((r) => r.status?.toUpperCase() === 'REJECTED');

  const getOrgInfo = (req: JoinRequest): Org => {
    if (req.organization) return req.organization;
    const match = organizations.find((o) => o.id === req.organizationId);
    return match || { id: req.organizationId, name: `Organization #${req.organizationId}`, email: '' };
  };

  const joinMutation = useMutation({
    mutationFn: (orgId: number) => gqlRequest(REQUEST_JOIN_ORG_MUTATION, { orgId }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['listOrganizations'] });
      qc.invalidateQueries({ queryKey: ['listMyJoinRequests'] });
    },
  });

  const handleSendRequests = async () => {
    setSuccess(null);
    setError(null);
    try {
      const results = await Promise.allSettled(
        selected.map((orgId) => joinMutation.mutateAsync(orgId))
      );
      const successful = results.filter((r) => r.status === 'fulfilled');
      const failed = results.filter((r) => r.status === 'rejected') as PromiseRejectedResult[];

      if (successful.length > 0) {
        setSuccess(
          `Join request${successful.length > 1 ? 's' : ''} sent to ${successful.length} organization${successful.length > 1 ? 's' : ''}.`
        );
      }

      if (failed.length > 0) {
        const errorMessages = Array.from(
          new Set(
            failed.map(
              (f) =>
                f.reason?.response?.errors?.[0]?.message ||
                f.reason?.message ||
                'Failed to send request'
            )
          )
        ).join(', ');
        setError(errorMessages);
      }

      const succeededIds = selected.filter((_, idx) => results[idx].status === 'fulfilled');
      setSelected((prev) => prev.filter((id) => !succeededIds.includes(id)));
    } catch (err: any) {
      setError(err?.response?.errors?.[0]?.message || 'Failed to send request(s)');
    }
  };

  const toggleOrg = (id: number) => {
    // Only allow selecting orgs without active request (APPROVED, PENDING, REJECTED)
    const req = requestByOrgId.get(id);
    const status = req?.status?.toUpperCase();
    if (status === 'APPROVED' || status === 'PENDING' || status === 'REJECTED') return;
    setSelected((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]
    );
  };

  // --- Org-created dev: only sees their single org ---
  if (isOrgCreated) {
    return (
      <div className="space-y-4">
        <div className="bg-[#1e1e1e] border border-white/5 rounded-2xl p-6">
          <h3 className="text-sm font-medium text-gray-400 uppercase tracking-wider mb-4">Your Organization</h3>
          <div className="flex items-center gap-4 py-2">
            <div className="w-10 h-10 rounded-xl bg-blue-500/20 text-blue-400 flex items-center justify-center text-sm font-bold">
              Org
            </div>
            <div>
              <p className="text-sm font-medium text-white">Organization ID: {createdBy}</p>
              <p className="text-xs text-gray-500">You were created by this organization</p>
            </div>
            <span className="ml-auto text-xs px-2 py-0.5 rounded-full bg-blue-500/10 text-blue-400 border border-blue-500/20">
              Managed
            </span>
          </div>
          <p className="mt-4 text-xs text-gray-600">
            Since your account was created by an organization, you cannot join additional organizations.
          </p>
        </div>
      </div>
    );
  }

  const isLoading = orgsLoading || requestsLoading;

  // --- Self-registered dev: can view all, joined, pending, and rejected orgs ---
  return (
    <div className="space-y-6">
      {/* Sub-tabs & Action */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="flex gap-1 bg-[#1a1a1a] p-1 rounded-xl">
          <button
            onClick={() => setSubTab('all')}
            className={`px-4 py-2 rounded-lg text-sm font-medium transition-all duration-200 ${
              subTab === 'all'
                ? 'bg-emerald-500 text-white shadow-lg shadow-emerald-500/20'
                : 'text-gray-400 hover:text-gray-200'
            }`}
          >
            All Organizations
            <span className="ml-2 text-xs px-1.5 py-0.5 rounded-full bg-white/10">
              {organizations.length}
            </span>
          </button>
          <button
            onClick={() => setSubTab('joined')}
            className={`px-4 py-2 rounded-lg text-sm font-medium transition-all duration-200 ${
              subTab === 'joined'
                ? 'bg-emerald-500 text-white shadow-lg shadow-emerald-500/20'
                : 'text-gray-400 hover:text-gray-200'
            }`}
          >
            Joined
            {joinedRequests.length > 0 && (
              <span className="ml-2 text-xs px-1.5 py-0.5 rounded-full bg-emerald-500/20 text-emerald-300">
                {joinedRequests.length}
              </span>
            )}
          </button>
          <button
            onClick={() => setSubTab('pending')}
            className={`px-4 py-2 rounded-lg text-sm font-medium transition-all duration-200 ${
              subTab === 'pending'
                ? 'bg-emerald-500 text-white shadow-lg shadow-emerald-500/20'
                : 'text-gray-400 hover:text-gray-200'
            }`}
          >
            Pending
            {pendingRequests.length > 0 && (
              <span className="ml-2 text-xs px-1.5 py-0.5 rounded-full bg-amber-500/20 text-amber-300">
                {pendingRequests.length}
              </span>
            )}
          </button>
          <button
            onClick={() => setSubTab('rejected')}
            className={`px-4 py-2 rounded-lg text-sm font-medium transition-all duration-200 ${
              subTab === 'rejected'
                ? 'bg-emerald-500 text-white shadow-lg shadow-emerald-500/20'
                : 'text-gray-400 hover:text-gray-200'
            }`}
          >
            Rejected
            {rejectedRequests.length > 0 && (
              <span className="ml-2 text-xs px-1.5 py-0.5 rounded-full bg-red-500/20 text-red-300">
                {rejectedRequests.length}
              </span>
            )}
          </button>
        </div>

        {subTab === 'all' && selected.length > 0 && (
          <button
            onClick={handleSendRequests}
            disabled={joinMutation.isPending}
            className="flex items-center gap-2 px-4 py-2 bg-emerald-500 hover:bg-emerald-400 text-white text-sm font-medium rounded-xl transition-all duration-200 shadow-lg shadow-emerald-500/20 active:scale-95 disabled:opacity-50"
          >
            {joinMutation.isPending ? (
              <svg className="w-4 h-4 animate-spin" fill="none" viewBox="0 0 24 24">
                <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" />
                <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8v8H4z" />
              </svg>
            ) : (
              <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                <path strokeLinecap="round" strokeLinejoin="round" d="M12 19l9 2-9-18-9 18 9-2zm0 0v-8" />
              </svg>
            )}
            Send Request{selected.length > 1 ? 's' : ''} ({selected.length})
          </button>
        )}
      </div>

      {/* Status Alerts */}
      {success && (
        <div className="flex items-center gap-2.5 bg-emerald-500/10 border border-emerald-500/20 rounded-xl px-4 py-3">
          <svg className="w-4 h-4 text-emerald-400 flex-shrink-0" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
            <path strokeLinecap="round" strokeLinejoin="round" d="M9 12l2 2 4-4m6 2a9 9 0 11-18 0 9 9 0 0118 0z" />
          </svg>
          <span className="text-emerald-400 text-sm">{success}</span>
        </div>
      )}

      {error && (
        <div className="flex items-center gap-2.5 bg-red-500/10 border border-red-500/20 rounded-xl px-4 py-3">
          <svg className="w-4 h-4 text-red-400 flex-shrink-0" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
            <path strokeLinecap="round" strokeLinejoin="round" d="M12 8v4m0 4h.01M21 12a9 9 0 11-18 0 9 9 0 0118 0z" />
          </svg>
          <span className="text-red-400 text-sm">{error}</span>
        </div>
      )}

      {/* Content based on subTab */}
      {isLoading ? (
        <Spinner />
      ) : subTab === 'all' ? (
        <div className="space-y-4">
          <div>
            <h3 className="text-base font-semibold text-white">Join Organizations</h3>
            <p className="text-xs text-gray-500 mt-0.5">Select organizations to send a join request. They will review and approve.</p>
          </div>

          {organizations.length === 0 ? (
            <div className="text-center py-16 text-gray-600">
              <svg className="w-12 h-12 mx-auto mb-3 opacity-30" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M19 21V5a2 2 0 00-2-2H7a2 2 0 00-2 2v16m14 0h2m-2 0h-5m-9 0H3m2 0h5M9 7h1m-1 4h1m4-4h1m-1 4h1m-5 10v-5a1 1 0 011-1h2a1 1 0 011 1v5m-4 0h4" />
              </svg>
              <p className="text-sm">No organizations available.</p>
            </div>
          ) : (
            <div className="space-y-3">
              {organizations.map((org) => {
                const isSelected = selected.includes(org.id);
                const req = requestByOrgId.get(org.id);
                const status = req?.status?.toUpperCase();
                const isRequested = status === 'APPROVED' || status === 'PENDING' || status === 'REJECTED';

                return (
                  <div
                    key={org.id}
                    onClick={() => toggleOrg(org.id)}
                    className={`flex items-center justify-between bg-[#1e1e1e] border rounded-xl px-5 py-4 transition-all duration-200 ${
                      isRequested
                        ? 'cursor-default border-white/5 opacity-80'
                        : isSelected
                        ? 'cursor-pointer border-emerald-500/50 bg-emerald-500/5'
                        : 'cursor-pointer border-white/5 hover:border-white/15'
                    }`}
                  >
                    <div className="flex items-center gap-4">
                      <div
                        className={`w-9 h-9 rounded-full flex items-center justify-center text-sm font-bold transition-all ${
                          isSelected
                            ? 'bg-emerald-500 text-white'
                            : status === 'APPROVED'
                            ? 'bg-emerald-500/20 text-emerald-400'
                            : status === 'PENDING'
                            ? 'bg-amber-500/20 text-amber-400'
                            : status === 'REJECTED'
                            ? 'bg-red-500/20 text-red-400'
                            : 'bg-blue-500/20 text-blue-400'
                        }`}
                      >
                        {isSelected ? (
                          <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2.5}>
                            <path strokeLinecap="round" strokeLinejoin="round" d="M5 13l4 4L19 7" />
                          </svg>
                        ) : (
                          org.name.charAt(0).toUpperCase()
                        )}
                      </div>
                      <div>
                        <p className="text-sm font-medium text-white">{org.name}</p>
                        <p className="text-xs text-gray-500">{org.email}</p>
                      </div>
                    </div>

                    <div className="flex items-center gap-3">
                      {status === 'APPROVED' ? (
                        <span className="px-2.5 py-1 text-xs font-medium rounded-full bg-emerald-500/10 text-emerald-400 border border-emerald-500/20 flex items-center gap-1.5">
                          <span className="w-1.5 h-1.5 rounded-full bg-emerald-400" />
                          Joined
                        </span>
                      ) : status === 'PENDING' ? (
                        <span className="px-2.5 py-1 text-xs font-medium rounded-full bg-amber-500/10 text-amber-400 border border-amber-500/20 flex items-center gap-1.5">
                          <span className="w-1.5 h-1.5 rounded-full bg-amber-400" />
                          Pending
                        </span>
                      ) : status === 'REJECTED' ? (
                        <span className="px-2.5 py-1 text-xs font-medium rounded-full bg-red-500/10 text-red-400 border border-red-500/20 flex items-center gap-1.5">
                          <span className="w-1.5 h-1.5 rounded-full bg-red-400" />
                          Rejected
                        </span>
                      ) : (
                        <div
                          className={`w-5 h-5 rounded-md border-2 flex items-center justify-center transition-all ${
                            isSelected ? 'border-emerald-500 bg-emerald-500' : 'border-gray-600'
                          }`}
                        >
                          {isSelected && (
                            <svg className="w-3 h-3 text-white" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={3}>
                              <path strokeLinecap="round" strokeLinejoin="round" d="M5 13l4 4L19 7" />
                            </svg>
                          )}
                        </div>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      ) : subTab === 'joined' ? (
        <div className="space-y-4">
          <div>
            <h3 className="text-base font-semibold text-white">Joined Organizations</h3>
            <p className="text-xs text-gray-500 mt-0.5">Organizations where your join request has been approved.</p>
          </div>

          {joinedRequests.length === 0 ? (
            <div className="text-center py-16 text-gray-600">
              <svg className="w-12 h-12 mx-auto mb-3 opacity-30" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M9 12l2 2 4-4m6 2a9 9 0 11-18 0 9 9 0 0118 0z" />
              </svg>
              <p className="text-sm">You haven't joined any organizations yet.</p>
              <p className="text-xs text-gray-600 mt-1">Explore available organizations in the All Organizations tab to send join requests.</p>
            </div>
          ) : (
            <div className="space-y-3">
              {joinedRequests.map((req) => {
                const org = getOrgInfo(req);
                return (
                  <div
                    key={req.id}
                    className="flex items-center justify-between bg-[#1e1e1e] border border-white/5 rounded-xl px-5 py-4"
                  >
                    <div className="flex items-center gap-4">
                      <div className="w-9 h-9 rounded-full bg-emerald-500/20 text-emerald-400 flex items-center justify-center text-sm font-bold">
                        {org.name.charAt(0).toUpperCase()}
                      </div>
                      <div>
                        <p className="text-sm font-medium text-white">{org.name}</p>
                        <p className="text-xs text-gray-500">{org.email}</p>
                      </div>
                    </div>
                    <div className="flex items-center gap-4">
                      <span className="text-xs text-gray-500">
                        Joined {formatDate(req.updatedAt || req.createdAt)}
                      </span>
                      <span className="px-2.5 py-1 text-xs font-medium rounded-full bg-emerald-500/10 text-emerald-400 border border-emerald-500/20 flex items-center gap-1.5">
                        <span className="w-1.5 h-1.5 rounded-full bg-emerald-400" />
                        Approved
                      </span>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      ) : subTab === 'pending' ? (
        <div className="space-y-4">
          <div>
            <h3 className="text-base font-semibold text-white">Pending Requests</h3>
            <p className="text-xs text-gray-500 mt-0.5">Requests waiting for review and approval from organizations.</p>
          </div>

          {pendingRequests.length === 0 ? (
            <div className="text-center py-16 text-gray-600">
              <svg className="w-12 h-12 mx-auto mb-3 opacity-30" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M12 8v4l3 3m6-3a9 9 0 11-18 0 9 9 0 0118 0z" />
              </svg>
              <p className="text-sm">No pending requests.</p>
              <p className="text-xs text-gray-600 mt-1">Select an organization from the All Organizations tab to request joining.</p>
            </div>
          ) : (
            <div className="space-y-3">
              {pendingRequests.map((req) => {
                const org = getOrgInfo(req);
                return (
                  <div
                    key={req.id}
                    className="flex items-center justify-between bg-[#1e1e1e] border border-white/5 rounded-xl px-5 py-4"
                  >
                    <div className="flex items-center gap-4">
                      <div className="w-9 h-9 rounded-full bg-amber-500/20 text-amber-400 flex items-center justify-center text-sm font-bold">
                        {org.name.charAt(0).toUpperCase()}
                      </div>
                      <div>
                        <p className="text-sm font-medium text-white">{org.name}</p>
                        <p className="text-xs text-gray-500">{org.email}</p>
                      </div>
                    </div>
                    <div className="flex items-center gap-4">
                      <span className="text-xs text-gray-500">
                        Requested {formatDate(req.createdAt)}
                      </span>
                      <span className="px-2.5 py-1 text-xs font-medium rounded-full bg-amber-500/10 text-amber-400 border border-amber-500/20 flex items-center gap-1.5">
                        <span className="w-1.5 h-1.5 rounded-full bg-amber-400 animate-pulse" />
                        Pending
                      </span>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      ) : (
        <div className="space-y-4">
          <div>
            <h3 className="text-base font-semibold text-white">Rejected Requests</h3>
            <p className="text-xs text-gray-500 mt-0.5">Organizations that have declined your join request.</p>
          </div>

          {rejectedRequests.length === 0 ? (
            <div className="text-center py-16 text-gray-600">
              <svg className="w-12 h-12 mx-auto mb-3 opacity-30" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M10 14l2-2m0 0l2-2m-2 2l-2-2m2 2l2 2m7-2a9 9 0 11-18 0 9 9 0 0118 0z" />
              </svg>
              <p className="text-sm">No rejected requests.</p>
            </div>
          ) : (
            <div className="space-y-3">
              {rejectedRequests.map((req) => {
                const org = getOrgInfo(req);
                return (
                  <div
                    key={req.id}
                    className="flex items-center justify-between bg-[#1e1e1e] border border-white/5 rounded-xl px-5 py-4"
                  >
                    <div className="flex items-center gap-4">
                      <div className="w-9 h-9 rounded-full bg-red-500/20 text-red-400 flex items-center justify-center text-sm font-bold">
                        {org.name.charAt(0).toUpperCase()}
                      </div>
                      <div>
                        <p className="text-sm font-medium text-white">{org.name}</p>
                        <p className="text-xs text-gray-500">{org.email}</p>
                      </div>
                    </div>
                    <div className="flex items-center gap-4">
                      <span className="text-xs text-gray-500">
                        Declined {formatDate(req.updatedAt || req.createdAt)}
                      </span>
                      <span className="px-2.5 py-1 text-xs font-medium rounded-full bg-red-500/10 text-red-400 border border-red-500/20 flex items-center gap-1.5">
                        <span className="w-1.5 h-1.5 rounded-full bg-red-400" />
                        Rejected
                      </span>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
