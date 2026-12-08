'use client';
import { sessionFetch } from '@/lib/portal-session';

import * as React from 'react';
import {
  User,
  ShieldCheck,
  AlertTriangle,
  RefreshCw,
  Calendar,
  Phone,
  Mail,
  Heart,
  Clock,
  Lock,
  MessageSquarePlus,
  Edit3,
  Trash2,
  X,
} from 'lucide-react';
import { HECApplication, RoleType } from '@/types/workflow';
import { getPersonalMismatches } from '@/services/workflowEngine';
import { Card } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';

function useProtectedClaimPhoto(url: string): string {
  const [photo, setPhoto] = React.useState('');
  React.useEffect(() => {
    setPhoto('');
    if (!url || !url.includes('/api/v1/staff/documents/')) return;
    const controller = new AbortController();
    let objectUrl = '';
    const token = localStorage.getItem('hec_worker_token');
    if (!token) return;
    sessionFetch(url, {
      headers: { Authorization: 'Bearer ' + token },
      signal: controller.signal,
    })
      .then(async (response) => {
        if (!response.ok) throw new Error('Photo unavailable');
        const blob = await response.blob();
        if (!controller.signal.aborted && blob.type.startsWith('image/')) {
          objectUrl = URL.createObjectURL(blob);
          setPhoto(objectUrl);
        }
      })
      .catch(() => {});
    return () => {
      controller.abort();
      if (objectUrl) URL.revokeObjectURL(objectUrl);
    };
  }, [url]);
  return photo;
}

function ProtectedClaimPhoto({ url, name }: { url: string; name: string }) {
  const photo = useProtectedClaimPhoto(url);
  return photo ? (
    <img src={photo} alt={name} className="size-11 rounded-md object-cover" />
  ) : (
    <div className="flex size-11 items-center justify-center rounded-md bg-[#13c2b6] text-sm font-bold text-black shadow-inner">
      {name.slice(0, 2).toUpperCase()}
    </div>
  );
}

interface StickyPersonalComparisonProps {
  application: HECApplication;
  onAddRemark?: (
    fieldTitle: string,
    claimedValue: string,
    comment?: string,
    remarkId?: string
  ) => Promise<void> | void;
  onDeleteRemark?: (remarkId: string) => Promise<void> | void;
  effectiveRole?: RoleType;
  onNadraRefresh: () => void;
  isRefreshingNadra?: boolean;
  isReadOnly?: boolean;
}

export function StickyPersonalComparison({
  application,
  onAddRemark,
  onDeleteRemark,
  effectiveRole,
  onNadraRefresh,
  isRefreshingNadra = false,
  isReadOnly = false,
}: StickyPersonalComparisonProps) {
  const [activeRemarkField, setActiveRemarkField] = React.useState<{
    label: string;
    value: string;
  } | null>(null);
  const [editingRemarkId, setEditingRemarkId] = React.useState<string | null>(
    null
  );
  const [remarkInput, setRemarkInput] = React.useState('');
  const [isSavingRemark, setIsSavingRemark] = React.useState(false);

  const mismatches = React.useMemo(
    () => getPersonalMismatches(application),
    [application]
  );

  const isFieldMismatched = (field: string) =>
    mismatches.some((m) => m.field === field);

  const { personalDetails, nadraData } = application;

  const personalFields: Array<{
    key: string;
    label: string;
    value: string;
    mismatchFields: string[];
    icon?: React.ReactNode;
    mono?: boolean;
  }> = [
    {
      key: 'fullName',
      label: 'Full Name',
      value: personalDetails.fullName,
      mismatchFields: ['fullName'],
    },
    {
      key: 'fatherName',
      label: 'Father Name',
      value: personalDetails.fatherName,
      mismatchFields: ['fatherName'],
    },
    {
      key: 'cnic',
      label: 'CNIC',
      value: personalDetails.cnic,
      mismatchFields: ['cnic'],
      mono: true,
    },
    {
      key: 'maritalStatus',
      label: 'Marital Status',
      value: personalDetails.maritalStatus,
      mismatchFields: ['maritalStatus'],
      icon: <Heart className="size-2.5 text-slate-400" />,
    },
    {
      key: 'phoneNumber',
      label: 'Phone',
      value: personalDetails.phoneNumber,
      mismatchFields: ['phoneNumber'],
      icon: <Phone className="size-2.5 text-slate-400" />,
      mono: true,
    },
    {
      key: 'secondaryNumber',
      label: 'Secondary No',
      value: personalDetails.secondaryNumber || '—',
      mismatchFields: [],
      mono: true,
    },
    {
      key: 'dobGender',
      label: 'DOB & Gender',
      value: `${personalDetails.dateOfBirth} (${personalDetails.gender ? personalDetails.gender[0] : '—'})`,
      mismatchFields: ['dateOfBirth', 'gender'],
      icon: <Calendar className="size-2.5 text-slate-400" />,
      mono: true,
    },
    {
      key: 'emailAddress',
      label: 'Email',
      value: personalDetails.emailAddress,
      mismatchFields: ['emailAddress'],
      icon: <Mail className="size-2.5 text-slate-400" />,
    },
    {
      key: 'dateOfExpiry',
      label: 'CNIC Expiry',
      value: personalDetails.dateOfExpiry,
      mismatchFields: ['dateOfExpiry'],
      icon: <Clock className="size-2.5 text-slate-400" />,
      mono: true,
    },
  ];

  const personalFieldLabels = new Set(
    personalFields.map((f) => f.label.toLowerCase())
  );
  const personalRemarks = React.useMemo(
    () =>
      application.remarks.filter((r) => {
        const ft = (r.fieldTitle || '').toLowerCase();
        return (
          personalFieldLabels.has(ft) ||
          ft.startsWith('personal details') ||
          ft.startsWith('nadra')
        );
      }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [application.remarks]
  );

  const canModifyRemark = (rem: {
    authorRole?: RoleType;
    authorUserId?: string;
    stage?: string;
  }): boolean => {
    if (isReadOnly) return false;
    if (rem.stage && rem.stage !== application.currentState) return false;
    if (!effectiveRole || effectiveRole === 'ROLE_HEC_MANAGER') {
      return true;
    }
    return (
      rem.authorRole === effectiveRole ||
      (!rem.authorRole && effectiveRole === 'ROLE_HEC_SCRUTINY')
    );
  };

  const handleSavePersonalRemark = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!onAddRemark || !activeRemarkField || !remarkInput.trim()) return;
    setIsSavingRemark(true);
    try {
      await onAddRemark(
        activeRemarkField.label,
        activeRemarkField.value,
        remarkInput.trim(),
        editingRemarkId || undefined
      );
      setActiveRemarkField(null);
      setEditingRemarkId(null);
      setRemarkInput('');
    } finally {
      setIsSavingRemark(false);
    }
  };

  return (
    <div className="sticky top-16 z-20 border-b border-slate-200 bg-white/95 px-4 py-3 shadow-sm backdrop-blur-md transition-all sm:px-6">
      <div className="mx-auto max-w-7xl space-y-2.5">
        {/* Dynamic Candidate Application Header */}
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 bg-slate-50/80 px-4 py-2.5 text-xs text-slate-800">
          <div className="flex flex-wrap items-center gap-3">
            <span className="font-heading text-sm font-extrabold text-black">
              {personalDetails.fullName}
            </span>
            <span className="font-mono text-slate-500">
              CNIC:{' '}
              <strong className="text-black">{personalDetails.cnic}</strong>
            </span>
            <span className="font-mono text-slate-500">
              App ID:{' '}
              <strong className="text-[#13c2b6]">{application.id}</strong>
            </span>
            <span className="font-mono text-slate-500">
              Tracking:{' '}
              <strong className="text-black">
                {application.trackingNumber}
              </strong>
            </span>
          </div>

          <div className="flex items-center gap-2">
            <Badge
              variant="outline"
              className="border-slate-300 text-[10px] font-semibold text-slate-700"
            >
              {application.targetDegreeTitle}
            </Badge>
            <Badge className="bg-[#13c2b6] text-[10px] font-bold text-black">
              {application.semanticStatus}
            </Badge>
          </div>
        </div>

        {/* Discrepancy Warning Banner if mismatches exist */}
        {mismatches.length > 0 && (
          <div className="flex flex-col items-start justify-between gap-2 rounded-lg border border-amber-300 bg-amber-50 px-3.5 py-1.5 text-xs font-medium text-amber-900 shadow-2xs sm:flex-row sm:items-center">
            <div className="flex items-center gap-2">
              <AlertTriangle className="size-4 shrink-0 text-amber-600" />
              <span>
                <strong>NADRA Identity Discrepancy Flagged:</strong>{' '}
                {mismatches.length} attribute mismatch
                {mismatches.length > 1 ? 'es' : ''} detected between applicant
                claim and official citizen records (
                {mismatches.map((m) => m.label).join(', ')}).
              </span>
            </div>
            <Badge
              variant="outline"
              className="border-amber-400 bg-amber-100 font-mono text-[10px] font-bold text-amber-900"
            >
              Scrutiny Review Required
            </Badge>
          </div>
        )}

        {/* 2 Horizontal Comparison Cards Grid */}
        <div className="grid grid-cols-1 gap-3 sm:gap-4 lg:grid-cols-2">
          {/* =========================================================================
              CARD 1: User-Provided Information (Locked Student Claim + Inline Remarks)
              ========================================================================= */}
          <Card className="flex flex-col justify-between border border-slate-200 bg-white p-3.5 shadow-2xs">
            {/* Header Strip */}
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-2">
              <div className="flex items-center gap-2">
                <div className="flex size-6 items-center justify-center rounded-md bg-slate-100 text-slate-700">
                  <User className="size-3.5" />
                </div>
                <h4 className="text-xs font-bold tracking-wide text-slate-900 uppercase">
                  1. User-Provided Information
                </h4>
              </div>
              <div className="flex items-center gap-1.5">
                {!isReadOnly && onAddRemark && (
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    onClick={() => {
                      const first = personalFields[0];
                      setActiveRemarkField({
                        label: first.label,
                        value: first.value,
                      });
                      setEditingRemarkId(null);
                      setRemarkInput('');
                    }}
                    className="h-6 gap-1 border-[#13c2b6]/40 bg-[#13c2b6]/10 px-2 text-[10px] font-bold text-[#009588] hover:bg-[#13c2b6]/20"
                  >
                    <MessageSquarePlus className="size-3" />
                    <span>Add Remarks</span>
                  </Button>
                )}
                <Badge
                  variant="outline"
                  title="The applicant's originally submitted personal details cannot be edited by officers. Use Add Remarks to attach observations."
                  className="flex items-center gap-1 border-slate-300 bg-slate-50 font-mono text-[10px] font-semibold text-slate-700"
                >
                  <Lock className="size-2.5 text-slate-500" />
                  <span>Applicant Profile • Read-Only</span>
                </Badge>
              </div>
            </div>

            {/* Content: Grid with Profile Picture on the Right */}
            <div className="mt-2.5 flex items-start justify-between gap-3">
              {/* 9 Attribute Grid */}
              <div className="grid flex-1 grid-cols-2 gap-x-2.5 gap-y-1.5 text-xs sm:grid-cols-3">
                {personalFields.map((field) => {
                  const hasMismatch = field.mismatchFields.some((m) =>
                    isFieldMismatched(m)
                  );
                  const fieldRemarksCount = personalRemarks.filter(
                    (r) =>
                      r.fieldTitle.toLowerCase() === field.label.toLowerCase()
                  ).length;

                  return (
                    <div
                      key={field.key}
                      className={`group rounded p-1.5 transition-colors ${
                        hasMismatch
                          ? 'border border-amber-300 bg-amber-50/80 ring-1 ring-amber-400/40'
                          : fieldRemarksCount > 0
                            ? 'border border-[#13c2b6]/40 bg-[#13c2b6]/5'
                            : 'hover:bg-slate-50'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-1 text-[10px] font-medium text-slate-400">
                        <span className="flex items-center gap-1 truncate">
                          {field.icon}
                          {field.label}
                        </span>
                        <div className="flex shrink-0 items-center gap-1">
                          {hasMismatch && (
                            <span className="flex items-center gap-0.5 rounded bg-amber-100/90 px-1 py-0.5 text-[9px] font-bold text-amber-700">
                              <AlertTriangle className="size-2.5" /> Mismatch
                            </span>
                          )}
                          {fieldRemarksCount > 0 && (
                            <span className="rounded bg-[#13c2b6]/15 px-1 py-0.5 font-mono text-[9px] font-bold text-[#009588]">
                              {fieldRemarksCount}
                            </span>
                          )}
                          {!isReadOnly && onAddRemark && (
                            <button
                              type="button"
                              onClick={() => {
                                setActiveRemarkField({
                                  label: field.label,
                                  value: field.value,
                                });
                                setEditingRemarkId(null);
                                setRemarkInput('');
                              }}
                              title={`Add remark on ${field.label}`}
                              className="rounded p-0.5 text-[#009588] opacity-80 transition hover:bg-[#13c2b6]/20 hover:opacity-100"
                            >
                              <MessageSquarePlus className="size-3" />
                            </button>
                          )}
                        </div>
                      </div>
                      <div
                        className={`mt-0.5 truncate text-[11px] font-bold ${
                          field.mono ? 'font-mono tabular-nums' : ''
                        } ${hasMismatch ? 'text-amber-950' : 'text-slate-900'}`}
                        title={field.value}
                      >
                        {field.value}
                      </div>
                    </div>
                  );
                })}
              </div>

              {/* 10. Profile Picture on the RIGHT */}
              <div className="flex size-18 shrink-0 flex-col items-center justify-center overflow-hidden rounded-lg border-2 border-slate-200 bg-slate-50 p-1 text-center shadow-2xs">
                <ProtectedClaimPhoto
                  url={personalDetails.profilePictureUrl}
                  name={personalDetails.fullName}
                />
                <span className="mt-1 font-mono text-[8px] text-slate-500 uppercase">
                  Claim Photo
                </span>
              </div>
            </div>

            {/* Inline Remark Composer Bar for User-Provided Information */}
            {activeRemarkField && !isReadOnly && onAddRemark && (
              <form
                onSubmit={handleSavePersonalRemark}
                className="mt-2.5 space-y-2 rounded-lg border border-[#13c2b6]/40 bg-[#f8fafc] p-2.5 text-xs"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <span className="text-[11px] font-bold text-slate-800">
                      {editingRemarkId ? 'Edit Remark on:' : 'Add Remark on:'}
                    </span>
                    <select
                      value={activeRemarkField.label}
                      disabled={Boolean(editingRemarkId)}
                      onChange={(e) => {
                        const matched = personalFields.find(
                          (f) => f.label === e.target.value
                        );
                        if (matched) {
                          setActiveRemarkField({
                            label: matched.label,
                            value: matched.value,
                          });
                        }
                      }}
                      className="rounded border border-slate-300 bg-white px-2 py-0.5 text-[11px] font-semibold text-slate-900 outline-none focus:border-[#13c2b6]"
                    >
                      {personalFields.map((f) => (
                        <option key={f.key} value={f.label}>
                          {f.label} ({f.value})
                        </option>
                      ))}
                    </select>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      setActiveRemarkField(null);
                      setEditingRemarkId(null);
                      setRemarkInput('');
                    }}
                    className="rounded p-0.5 text-slate-400 hover:bg-slate-200 hover:text-slate-700"
                    title="Close"
                  >
                    <X className="size-3.5" />
                  </button>
                </div>
                <div className="flex items-center gap-2">
                  <Input
                    value={remarkInput}
                    onChange={(e) => setRemarkInput(e.target.value)}
                    placeholder={`Enter remark for ${activeRemarkField.label}...`}
                    className="h-7 flex-1 border-slate-300 bg-white text-xs focus:border-[#13c2b6]"
                    autoFocus
                    required
                  />
                  <Button
                    type="submit"
                    size="sm"
                    disabled={isSavingRemark || !remarkInput.trim()}
                    className="h-7 rounded-md bg-[#13c2b6] px-3 text-[11px] font-semibold text-white hover:bg-[#0fb2a6]"
                  >
                    {isSavingRemark
                      ? 'Saving...'
                      : editingRemarkId
                        ? 'Update'
                        : 'Save Remark'}
                  </Button>
                </div>
              </form>
            )}

            {/* Existing Personal Remarks List (Editable in Active Stage, Read-Only After) */}
            {personalRemarks.length > 0 && (
              <div className="mt-2.5 max-h-24 space-y-1 overflow-y-auto border-t border-slate-100 pt-2">
                {personalRemarks.map((rem) => {
                  const canModify = canModifyRemark(rem);
                  return (
                    <div
                      key={rem.id}
                      className="flex items-center justify-between gap-2 rounded-md border border-amber-200 bg-amber-50/80 px-2.5 py-1 text-[11px]"
                    >
                      <div className="min-w-0 flex-1 truncate text-amber-950">
                        <strong className="font-semibold">
                          {rem.fieldTitle}:
                        </strong>{' '}
                        &ldquo;{rem.comment}&rdquo;{' '}
                        <span className="font-mono text-[9px] text-amber-800">
                          — {rem.authorName} ({rem.authorRole})
                        </span>
                      </div>
                      <div className="flex shrink-0 items-center gap-1">
                        {canModify ? (
                          <>
                            <button
                              type="button"
                              onClick={() => {
                                setActiveRemarkField({
                                  label: rem.fieldTitle,
                                  value: rem.claimedValue,
                                });
                                setEditingRemarkId(rem.id);
                                setRemarkInput(rem.comment);
                              }}
                              className="inline-flex items-center gap-0.5 rounded bg-white px-1.5 py-0.5 text-[10px] font-semibold text-[#009588] shadow-2xs hover:bg-emerald-50"
                              title="Edit Remark"
                            >
                              <Edit3 className="size-2.5" />
                              Edit
                            </button>
                            {onDeleteRemark && (
                              <button
                                type="button"
                                onClick={() => onDeleteRemark(rem.id)}
                                className="rounded bg-white p-0.5 text-rose-600 shadow-2xs hover:bg-rose-50"
                                title="Delete Remark"
                              >
                                <Trash2 className="size-2.5" />
                              </button>
                            )}
                          </>
                        ) : (
                          <span className="inline-flex items-center gap-0.5 rounded bg-white/80 px-1.5 py-0.5 text-[9px] font-semibold text-slate-500">
                            <Lock className="size-2.5" />
                            Read-Only
                          </span>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </Card>

          {/* =========================================================================
              CARD 2: Data From NADRA (Mirrored Grid with Profile Photo on the Right)
              ========================================================================= */}
          <Card className="flex flex-col justify-between border border-emerald-200 bg-emerald-50/20 p-3.5 shadow-2xs">
            {/* Header Strip */}
            <div className="flex items-center justify-between border-b border-emerald-100 pb-2">
              <div className="flex items-center gap-2">
                <div className="flex size-6 items-center justify-center rounded-md bg-emerald-100 text-[#064E3B]">
                  <ShieldCheck className="size-3.5" />
                </div>
                <h4 className="text-xs font-bold tracking-wide text-[#064E3B] uppercase">
                  2. Official Data From NADRA
                </h4>
              </div>

              <div className="flex items-center gap-2">
                <Button
                  size="sm"
                  variant="outline"
                  onClick={onNadraRefresh}
                  disabled={
                    isRefreshingNadra ||
                    isReadOnly ||
                    nadraData.verificationStatus === 'VERIFIED'
                  }
                  className="h-6 gap-1 border-emerald-300 bg-white px-2 text-[11px] font-semibold text-emerald-800 hover:bg-emerald-50 disabled:opacity-50"
                >
                  <RefreshCw
                    className={`size-3 ${isRefreshingNadra ? 'animate-spin' : ''}`}
                  />
                  <span>
                    {nadraData.verificationStatus === 'VERIFIED'
                      ? 'Verified from NADRA'
                      : 'Refresh From NADRA'}
                  </span>
                </Button>
                <Badge
                  className={`font-mono text-[10px] font-bold ${
                    nadraData.verificationStatus === 'VERIFIED'
                      ? 'bg-emerald-600 text-white'
                      : 'bg-amber-600 text-white'
                  }`}
                >
                  {nadraData.verificationStatus}
                </Badge>
              </div>
            </div>

            {/* Content: Mirrored Grid with NADRA Profile Photo on the Right */}
            <div className="mt-2.5 flex items-start justify-between gap-3">
              {/* 10 Attribute Mirrored Grid */}
              <div className="grid flex-1 grid-cols-2 gap-x-2.5 gap-y-1.5 text-xs sm:grid-cols-3">
                {/* 1. Full Name */}
                <div className="rounded p-1.5">
                  <div className="text-[10px] font-medium text-slate-400">
                    Full Name (NADRA)
                  </div>
                  <div
                    className="mt-0.5 truncate font-bold text-slate-900"
                    title={nadraData.fullName}
                  >
                    {nadraData.fullName}
                  </div>
                </div>

                {/* 2. Father Name (Highlighted if mismatch) */}
                <div
                  className={`rounded p-1.5 ${
                    isFieldMismatched('fatherName')
                      ? 'border border-amber-300 bg-amber-100/90 font-bold text-amber-950'
                      : ''
                  }`}
                >
                  <div className="flex items-center gap-1 text-[10px] font-medium text-slate-400">
                    <span>Father Name (NADRA)</span>
                  </div>
                  <div
                    className="mt-0.5 truncate font-bold text-slate-900"
                    title={nadraData.fatherName}
                  >
                    {nadraData.fatherName}
                  </div>
                </div>

                {/* 3. CNIC */}
                <div className="rounded p-1.5">
                  <div className="text-[10px] font-medium text-slate-400">
                    CNIC (NADRA)
                  </div>
                  <div className="mt-0.5 font-mono font-bold text-slate-900 tabular-nums">
                    {nadraData.cnic}
                  </div>
                </div>

                {/* 4. Marital Status */}
                <div className="rounded p-1.5">
                  <div className="text-[10px] font-medium text-slate-400">
                    Marital Status (NADRA)
                  </div>
                  <div className="mt-0.5 font-semibold text-slate-800">
                    {nadraData.maritalStatus}
                  </div>
                </div>

                {/* 5. Phone Number */}
                <div className="rounded p-1.5">
                  <div className="text-[10px] font-medium text-slate-400">
                    Registered Mobile
                  </div>
                  <div className="mt-0.5 truncate font-mono text-[11px] font-semibold text-slate-800 tabular-nums">
                    {nadraData.phoneNumber}
                  </div>
                </div>

                {/* 6. Secondary Number */}
                <div className="rounded p-1.5">
                  <div className="text-[10px] font-medium text-slate-400">
                    Secondary Mobile
                  </div>
                  <div className="mt-0.5 truncate font-mono text-[11px] font-medium text-slate-600 tabular-nums">
                    {nadraData.secondaryNumber || 'None'}
                  </div>
                </div>

                {/* 7. Date of Birth & Gender */}
                <div className="rounded p-1.5">
                  <div className="text-[10px] font-medium text-slate-400">
                    DOB & Gender (NADRA)
                  </div>
                  <div className="mt-0.5 font-mono text-[11px] font-semibold text-slate-900 tabular-nums">
                    {nadraData.dateOfBirth} (
                    {nadraData.gender ? nadraData.gender[0] : '—'})
                  </div>
                </div>

                {/* 8. Email Address */}
                <div className="rounded p-1.5">
                  <div className="text-[10px] font-medium text-slate-400">
                    Email on Record
                  </div>
                  <div
                    className="mt-0.5 truncate text-[11px] font-semibold text-slate-800"
                    title={nadraData.emailAddress}
                  >
                    {nadraData.emailAddress}
                  </div>
                </div>

                {/* 9. Date of Expiry */}
                <div className="rounded p-1.5">
                  <div className="text-[10px] font-medium text-slate-400">
                    Card Expiry
                  </div>
                  <div className="mt-0.5 font-mono text-[11px] font-semibold text-slate-800 tabular-nums">
                    {nadraData.dateOfExpiry}
                  </div>
                </div>
              </div>

              {/* 10. NADRA Bio Shield on the RIGHT */}
              <div className="flex size-18 shrink-0 flex-col items-center justify-center overflow-hidden rounded-lg border-2 border-emerald-300 bg-emerald-100/70 p-1 text-center shadow-2xs">
                <div className="flex size-11 items-center justify-center rounded-md bg-emerald-700 text-white shadow-inner">
                  <ShieldCheck className="size-6 text-emerald-100" />
                </div>
                <span className="mt-1 font-mono text-[8px] font-bold text-emerald-900 uppercase">
                  NADRA Bio
                </span>
              </div>
            </div>
          </Card>
        </div>
      </div>
    </div>
  );
}
