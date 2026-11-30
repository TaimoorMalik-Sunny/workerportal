'use client';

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
} from 'lucide-react';
import { HECApplication } from '@/types/workflow';
import { getPersonalMismatches } from '@/services/workflowEngine';
import { Card } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';

interface StickyPersonalComparisonProps {
  application: HECApplication;
  onAddRemark?: (
    fieldTitle: string,
    claimedValue: string,
    observedValue?: string
  ) => void;
  onNadraRefresh: () => void;
  isRefreshingNadra?: boolean;
  isReadOnly?: boolean;
}

export function StickyPersonalComparison({
  application,
  onNadraRefresh,
  isRefreshingNadra = false,
  isReadOnly = false,
}: StickyPersonalComparisonProps) {
  const mismatches = React.useMemo(
    () => getPersonalMismatches(application),
    [application]
  );

  const isFieldMismatched = (field: string) =>
    mismatches.some((m) => m.field === field);

  const { personalDetails, nadraData } = application;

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
              CNIC: <strong className="text-black">{personalDetails.cnic}</strong>
            </span>
            <span className="font-mono text-slate-500">
              App ID: <strong className="text-[#13c2b6]">{application.id}</strong>
            </span>
            <span className="font-mono text-slate-500">
              Tracking: <strong className="text-black">{application.trackingNumber}</strong>
            </span>
          </div>

          <div className="flex items-center gap-2">
            <Badge variant="outline" className="border-slate-300 text-[10px] font-semibold text-slate-700">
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
              CARD 1: User-Provided Information (Strictly Read-Only Submitted Claims)
              ========================================================================= */}
          <Card className="flex flex-col justify-between border border-slate-200 bg-white p-3.5 shadow-2xs">
            {/* Header Strip */}
            <div className="flex items-center justify-between border-b border-slate-100 pb-2">
              <div className="flex items-center gap-2">
                <div className="flex size-6 items-center justify-center rounded-md bg-slate-100 text-slate-700">
                  <User className="size-3.5" />
                </div>
                <h4 className="text-xs font-bold tracking-wide text-slate-900 uppercase">
                  1. User-Provided Information
                </h4>
              </div>
              <Badge
                variant="outline"
                className="border-slate-300 bg-slate-50 font-mono text-[10px] font-semibold text-slate-700 flex items-center gap-1"
              >
                <Lock className="size-2.5 text-slate-500" />
                <span>Read-Only • Submitted Claim</span>
              </Badge>
            </div>

            {/* Content: Grid with Profile Picture on the Right */}
            <div className="mt-2.5 flex items-start justify-between gap-3">
              {/* 10 Attribute Grid */}
              <div className="grid flex-1 grid-cols-2 gap-x-2.5 gap-y-1.5 text-xs sm:grid-cols-3">
                {/* 1. Full Name */}
                <div
                  className={`rounded p-1.5 transition-colors ${
                    isFieldMismatched('fullName')
                      ? 'border border-amber-300 bg-amber-50/80 ring-1 ring-amber-400/40'
                      : 'hover:bg-slate-50'
                  }`}
                >
                  <div className="flex items-center justify-between text-[10px] font-medium text-slate-400">
                    <span>Full Name</span>
                    {isFieldMismatched('fullName') && (
                      <span className="flex items-center gap-0.5 text-[9px] font-bold text-amber-700 bg-amber-100/90 px-1 py-0.5 rounded">
                        <AlertTriangle className="size-2.5" /> Mismatch
                      </span>
                    )}
                  </div>
                  <div
                    className="truncate font-bold text-slate-900 mt-0.5"
                    title={personalDetails.fullName}
                  >
                    {personalDetails.fullName}
                  </div>
                </div>

                {/* 2. Father Name */}
                <div
                  className={`rounded p-1.5 transition-colors ${
                    isFieldMismatched('fatherName')
                      ? 'border border-amber-300 bg-amber-50/80 ring-1 ring-amber-400/40'
                      : 'hover:bg-slate-50'
                  }`}
                >
                  <div className="flex items-center justify-between text-[10px] font-medium text-slate-400">
                    <span>Father Name</span>
                    {isFieldMismatched('fatherName') && (
                      <span className="flex items-center gap-0.5 text-[9px] font-bold text-amber-700 bg-amber-100/90 px-1 py-0.5 rounded">
                        <AlertTriangle className="size-2.5" /> Mismatch
                      </span>
                    )}
                  </div>
                  <div
                    className={`truncate font-bold mt-0.5 ${
                      isFieldMismatched('fatherName')
                        ? 'font-black text-amber-950'
                        : 'text-slate-900'
                    }`}
                    title={personalDetails.fatherName}
                  >
                    {personalDetails.fatherName}
                  </div>
                </div>

                {/* 3. CNIC */}
                <div
                  className={`rounded p-1.5 transition-colors ${
                    isFieldMismatched('cnic')
                      ? 'border border-amber-300 bg-amber-50/80 ring-1 ring-amber-400/40'
                      : 'hover:bg-slate-50'
                  }`}
                >
                  <div className="flex items-center justify-between text-[10px] font-medium text-slate-400">
                    <span>CNIC</span>
                    {isFieldMismatched('cnic') && (
                      <span className="flex items-center gap-0.5 text-[9px] font-bold text-amber-700 bg-amber-100/90 px-1 py-0.5 rounded">
                        <AlertTriangle className="size-2.5" /> Mismatch
                      </span>
                    )}
                  </div>
                  <div className="font-mono font-bold text-slate-900 tabular-nums mt-0.5">
                    {personalDetails.cnic}
                  </div>
                </div>

                {/* 4. Marital Status */}
                <div
                  className={`rounded p-1.5 transition-colors ${
                    isFieldMismatched('maritalStatus')
                      ? 'border border-amber-300 bg-amber-50/80'
                      : 'hover:bg-slate-50'
                  }`}
                >
                  <div className="flex items-center justify-between text-[10px] font-medium text-slate-400">
                    <span className="flex items-center gap-1">
                      <Heart className="size-2.5 text-slate-400" /> Marital Status
                    </span>
                    {isFieldMismatched('maritalStatus') && (
                      <span className="flex items-center gap-0.5 text-[9px] font-bold text-amber-700 bg-amber-100/90 px-1 py-0.5 rounded">
                        <AlertTriangle className="size-2.5" /> Mismatch
                      </span>
                    )}
                  </div>
                  <div className="font-semibold text-slate-800 mt-0.5">
                    {personalDetails.maritalStatus}
                  </div>
                </div>

                {/* 5. Phone Number */}
                <div
                  className={`rounded p-1.5 transition-colors ${
                    isFieldMismatched('phoneNumber')
                      ? 'border border-amber-300 bg-amber-50/80'
                      : 'hover:bg-slate-50'
                  }`}
                >
                  <div className="flex items-center justify-between text-[10px] font-medium text-slate-400">
                    <span className="flex items-center gap-1">
                      <Phone className="size-2.5 text-slate-400" /> Phone
                    </span>
                    {isFieldMismatched('phoneNumber') && (
                      <span className="flex items-center gap-0.5 text-[9px] font-bold text-amber-700 bg-amber-100/90 px-1 py-0.5 rounded">
                        <AlertTriangle className="size-2.5" /> Mismatch
                      </span>
                    )}
                  </div>
                  <div className="truncate font-mono text-[11px] font-semibold text-slate-800 tabular-nums mt-0.5">
                    {personalDetails.phoneNumber}
                  </div>
                </div>

                {/* 6. Secondary Number */}
                <div className="rounded p-1.5 hover:bg-slate-50">
                  <div className="text-[10px] font-medium text-slate-400">
                    Secondary No
                  </div>
                  <div className="truncate font-mono text-[11px] font-medium text-slate-700 tabular-nums mt-0.5">
                    {personalDetails.secondaryNumber || '—'}
                  </div>
                </div>

                {/* 7. Date of Birth & Gender */}
                <div
                  className={`rounded p-1.5 transition-colors ${
                    isFieldMismatched('dateOfBirth') ||
                    isFieldMismatched('gender')
                      ? 'border border-amber-300 bg-amber-50/80'
                      : 'hover:bg-slate-50'
                  }`}
                >
                  <div className="flex items-center justify-between text-[10px] font-medium text-slate-400">
                    <span className="flex items-center gap-1">
                      <Calendar className="size-2.5 text-slate-400" /> DOB & Gender
                    </span>
                    {(isFieldMismatched('dateOfBirth') || isFieldMismatched('gender')) && (
                      <span className="flex items-center gap-0.5 text-[9px] font-bold text-amber-700 bg-amber-100/90 px-1 py-0.5 rounded">
                        <AlertTriangle className="size-2.5" /> Mismatch
                      </span>
                    )}
                  </div>
                  <div className="font-mono text-[11px] font-semibold text-slate-900 tabular-nums mt-0.5">
                    {personalDetails.dateOfBirth} ({personalDetails.gender ? personalDetails.gender[0] : '—'})
                  </div>
                </div>

                {/* 8. Email Address */}
                <div
                  className={`rounded p-1.5 transition-colors ${
                    isFieldMismatched('emailAddress')
                      ? 'border border-amber-300 bg-amber-50/80'
                      : 'hover:bg-slate-50'
                  }`}
                >
                  <div className="flex items-center justify-between text-[10px] font-medium text-slate-400">
                    <span className="flex items-center gap-1">
                      <Mail className="size-2.5 text-slate-400" /> Email
                    </span>
                    {isFieldMismatched('emailAddress') && (
                      <span className="flex items-center gap-0.5 text-[9px] font-bold text-amber-700 bg-amber-100/90 px-1 py-0.5 rounded">
                        <AlertTriangle className="size-2.5" /> Mismatch
                      </span>
                    )}
                  </div>
                  <div
                    className="truncate text-[11px] font-semibold text-slate-800 mt-0.5"
                    title={personalDetails.emailAddress}
                  >
                    {personalDetails.emailAddress}
                  </div>
                </div>

                {/* 9. Date of Expiry */}
                <div
                  className={`rounded p-1.5 transition-colors ${
                    isFieldMismatched('dateOfExpiry')
                      ? 'border border-amber-300 bg-amber-50/80'
                      : 'hover:bg-slate-50'
                  }`}
                >
                  <div className="flex items-center justify-between text-[10px] font-medium text-slate-400">
                    <span className="flex items-center gap-1">
                      <Clock className="size-2.5 text-slate-400" /> CNIC Expiry
                    </span>
                    {isFieldMismatched('dateOfExpiry') && (
                      <span className="flex items-center gap-0.5 text-[9px] font-bold text-amber-700 bg-amber-100/90 px-1 py-0.5 rounded">
                        <AlertTriangle className="size-2.5" /> Mismatch
                      </span>
                    )}
                  </div>
                  <div className="font-mono text-[11px] font-semibold text-slate-800 tabular-nums mt-0.5">
                    {personalDetails.dateOfExpiry}
                  </div>
                </div>
              </div>

              {/* 10. Profile Picture on the RIGHT */}
              <div className="flex size-18 shrink-0 flex-col items-center justify-center overflow-hidden rounded-lg border-2 border-slate-200 bg-slate-50 p-1 text-center shadow-2xs">
                {personalDetails.profilePictureUrl && !personalDetails.profilePictureUrl.includes('default-avatar') ? (
                  <img
                    src={personalDetails.profilePictureUrl}
                    alt={personalDetails.fullName}
                    className="size-11 rounded-md object-cover"
                    onError={(e) => {
                      e.currentTarget.style.display = 'none';
                    }}
                  />
                ) : (
                  <div className="flex size-11 items-center justify-center rounded-md bg-[#13c2b6] text-sm font-bold text-black shadow-inner">
                    {personalDetails.fullName.slice(0, 2).toUpperCase()}
                  </div>
                )}
                <span className="mt-1 font-mono text-[8px] text-slate-500 uppercase">
                  Claim Photo
                </span>
              </div>
            </div>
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
                  disabled={isRefreshingNadra || isReadOnly}
                  className="h-6 gap-1 border-emerald-300 bg-white px-2 text-[11px] font-semibold text-emerald-800 hover:bg-emerald-50 disabled:opacity-50"
                >
                  <RefreshCw
                    className={`size-3 ${isRefreshingNadra ? 'animate-spin' : ''}`}
                  />
                  <span>Refresh From NADRA</span>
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
                    className="truncate font-bold text-slate-900 mt-0.5"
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
                    className="truncate font-bold text-slate-900 mt-0.5"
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
                  <div className="font-mono font-bold text-slate-900 tabular-nums mt-0.5">
                    {nadraData.cnic}
                  </div>
                </div>

                {/* 4. Marital Status */}
                <div className="rounded p-1.5">
                  <div className="text-[10px] font-medium text-slate-400">
                    Marital Status (NADRA)
                  </div>
                  <div className="font-semibold text-slate-800 mt-0.5">
                    {nadraData.maritalStatus}
                  </div>
                </div>

                {/* 5. Phone Number */}
                <div className="rounded p-1.5">
                  <div className="text-[10px] font-medium text-slate-400">
                    Registered Mobile
                  </div>
                  <div className="truncate font-mono text-[11px] font-semibold text-slate-800 tabular-nums mt-0.5">
                    {nadraData.phoneNumber}
                  </div>
                </div>

                {/* 6. Secondary Number */}
                <div className="rounded p-1.5">
                  <div className="text-[10px] font-medium text-slate-400">
                    Secondary Mobile
                  </div>
                  <div className="truncate font-mono text-[11px] font-medium text-slate-600 tabular-nums mt-0.5">
                    {nadraData.secondaryNumber || 'None'}
                  </div>
                </div>

                {/* 7. Date of Birth & Gender */}
                <div className="rounded p-1.5">
                  <div className="text-[10px] font-medium text-slate-400">
                    DOB & Gender (NADRA)
                  </div>
                  <div className="font-mono text-[11px] font-semibold text-slate-900 tabular-nums mt-0.5">
                    {nadraData.dateOfBirth} ({nadraData.gender ? nadraData.gender[0] : '—'})
                  </div>
                </div>

                {/* 8. Email Address */}
                <div className="rounded p-1.5">
                  <div className="text-[10px] font-medium text-slate-400">
                    Email on Record
                  </div>
                  <div
                    className="truncate text-[11px] font-semibold text-slate-800 mt-0.5"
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
                  <div className="font-mono text-[11px] font-semibold text-slate-800 tabular-nums mt-0.5">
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
