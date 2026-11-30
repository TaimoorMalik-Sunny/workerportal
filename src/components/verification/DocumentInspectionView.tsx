'use client';

import * as React from 'react';
import {
  ZoomIn,
  ZoomOut,
  RotateCw,
  Maximize2,
  Minimize2,
  Plus,
  Award,
  CreditCard,
  CheckCircle2,
  Move,
  Search,
  ExternalLink,
  FileText,
  Download,
  Lock,
} from 'lucide-react';
import { AcademicRecord, HECApplication } from '@/types/workflow';
import { DocumentCategoryTab } from './CategoryTabBar';
import { DocumentMagnifier } from './DocumentMagnifier';
import { Card, CardContent, CardHeader } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';

interface DocumentInspectionViewProps {
  application: HECApplication;
  activeTab: DocumentCategoryTab;
  onSaveRemark: (
    fieldTitle: string,
    claimedVal: string,
    comment: string
  ) => Promise<void>;
  isReadOnly?: boolean;
}

function isPdfUrl(url?: string): boolean {
  if (!url) return false;
  const clean = url.split('?')[0].toLowerCase();
  return clean.endsWith('.pdf');
}

function DocumentFileViewer({
  url,
  title,
  zoom,
  rotate,
  isMagnifierActive,
  loupeZoomLevel,
  onZoomChange,
  emptyMessage,
  minHeight = 'min-h-[340px]',
  frameHeight = 'h-[360px]',
}: {
  url?: string;
  title: string;
  zoom: number;
  rotate: number;
  isMagnifierActive: boolean;
  loupeZoomLevel: number;
  onZoomChange?: (z: number) => void;
  emptyMessage: string;
  minHeight?: string;
  frameHeight?: string;
}) {
  if (!url) {
    return (
      <div
        className={`flex flex-col items-center justify-center p-8 text-center text-slate-400 w-full ${minHeight}`}
      >
        <FileText className="size-10 text-slate-300 mb-2" />
        <p className="text-xs font-semibold text-slate-600">{emptyMessage}</p>
        <p className="text-[11px] text-slate-400 mt-1">
          No scanned document attached for this field.
        </p>
      </div>
    );
  }

  if (isPdfUrl(url)) {
    return (
      <div
        className={`flex flex-col items-center justify-center w-full ${minHeight} p-3 bg-slate-50 rounded-xl border border-slate-200`}
      >
        <div className="w-full flex items-center justify-between pb-2 px-1 text-xs text-slate-600 border-b border-slate-200 mb-2">
          <div className="flex items-center gap-1.5 font-semibold text-slate-800">
            <FileText className="size-4 text-[#13c2b6]" />
            <span className="truncate max-w-[220px]">{title}</span>
            <Badge
              variant="outline"
              className="text-[9px] bg-white text-slate-600 font-mono"
            >
              PDF
            </Badge>
          </div>
          <div className="flex items-center gap-2">
            <a
              href={url}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1 rounded bg-[#13c2b6]/10 px-2 py-1 text-[11px] font-semibold text-[#009588] hover:bg-[#13c2b6]/20 transition-colors"
            >
              <ExternalLink className="size-3" />
              <span>Open in New Tab</span>
            </a>
            <a
              href={url}
              download
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1 rounded border border-slate-200 bg-white px-2 py-1 text-[11px] font-semibold text-slate-700 hover:bg-slate-100 transition-colors"
            >
              <Download className="size-3" />
              <span>Download</span>
            </a>
          </div>
        </div>
        <iframe
          src={url}
          className={`w-full ${frameHeight} rounded-lg border border-slate-300 shadow-inner bg-white`}
          title={title}
        />
      </div>
    );
  }

  return (
    <div className="relative flex flex-col items-center justify-center w-full">
      <div className="w-full flex items-center justify-between pb-2 px-2 text-xs text-slate-600 mb-1">
        <span className="text-[11px] text-slate-500 font-medium truncate max-w-[240px]">
          {title}
        </span>
        <div className="flex items-center gap-2">
          <a
            href={url}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#13c2b6] hover:underline"
          >
            <ExternalLink className="size-3" />
            <span>Full Image</span>
          </a>
          <a
            href={url}
            download
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1 text-[11px] font-semibold text-slate-600 hover:underline"
          >
            <Download className="size-3" />
            <span>Download</span>
          </a>
        </div>
      </div>
      <DocumentMagnifier
        documentTitle={title}
        isExternalActive={isMagnifierActive}
        zoomLevel={loupeZoomLevel}
        onZoomChange={onZoomChange}
        previewWidth={360}
        previewHeight={230}
      >
        <div
          style={{
            transform: `scale(${zoom / 100}) rotate(${rotate}deg)`,
            transition: 'transform 0.2s ease-out',
          }}
          className="relative flex items-center justify-center max-w-full cursor-grab select-none active:cursor-grabbing overflow-hidden rounded-xl border border-slate-300 bg-white p-2 shadow-sm"
        >
          <img
            src={url}
            alt={title}
            className="max-h-[440px] w-auto max-w-full object-contain rounded-lg shadow-2xs"
            onError={(e) => {
              const target = e.currentTarget;
              target.style.display = 'none';
              if (target.parentElement) {
                const fallback = document.createElement('div');
                fallback.className = 'p-6 text-center text-xs text-slate-500';
                fallback.innerHTML = `<p class="font-semibold text-slate-700">Preview not directly supported</p><a href="${url}" target="_blank" rel="noopener noreferrer" class="mt-2 inline-flex items-center gap-1 text-[#13c2b6] underline font-medium">Open Document in Browser</a>`;
                target.parentElement.appendChild(fallback);
              }
            }}
          />
        </div>
      </DocumentMagnifier>
    </div>
  );
}

export function DocumentInspectionView({
  application,
  activeTab,
  onSaveRemark,
  isReadOnly = false,
}: DocumentInspectionViewProps) {
  // Personal Documents Sub-Tab (CNIC vs Other: Nikah/Disability)
  const [personalSubTab, setPersonalSubTab] = React.useState<
    'cnic' | 'other_cert'
  >('cnic');

  // CNIC Viewer State: CNIC Back (Left) & CNIC Front (Right)
  const [cnicZoomBack, setCnicZoomBack] = React.useState(100);
  const [cnicRotateBack, setCnicRotateBack] = React.useState(0);
  const [cnicZoomFront, setCnicZoomFront] = React.useState(100);
  const [cnicRotateFront, setCnicRotateFront] = React.useState(0);

  // Other Certificate State
  const [otherCertZoom, setOtherCertZoom] = React.useState(100);
  const [otherCertRotate, setOtherCertRotate] = React.useState(0);

  // Academic Split Screen State
  const [academicDocSubTab, setAcademicDocSubTab] = React.useState<
    'marksheet' | 'degree' | 'provisional'
  >('marksheet');
  const [academicZoom, setAcademicZoom] = React.useState(100);
  const [academicRotate, setAcademicRotate] = React.useState(0);
  const [isFullScreen, setIsFullScreen] = React.useState(false);
  const [isMagnifierActive, setIsMagnifierActive] = React.useState(false);
  const [loupeZoomLevel, setLoupeZoomLevel] = React.useState(2.5);

  // Inline remark adding state
  const [activeRemarkField, setActiveRemarkField] = React.useState<
    string | null
  >(null);
  const [remarkText, setRemarkText] = React.useState('');
  const [isSubmittingRemark, setIsSubmittingRemark] = React.useState(false);

  // Find corresponding academic record based on tab
  const activeRecord: AcademicRecord | undefined = React.useMemo(() => {
    switch (activeTab) {
      case 'SSC':
        return application.academicRecords.find((r) => r.level === 'SSC');
      case 'HSSC':
        return application.academicRecords.find((r) => r.level === 'HSSC');
      case 'DEGREE_14':
        return application.academicRecords.find(
          (r) => r.level === 'DEGREE_14_YEAR'
        );
      case 'DEGREE_16':
        return application.academicRecords.find(
          (r) => r.level === 'DEGREE_16_YEAR'
        );
      default:
        return undefined;
    }
  }, [activeTab, application.academicRecords]);

  const handleInlineRemarkSubmit = async (
    fieldTitle: string,
    claimedVal: string
  ) => {
    if (!remarkText.trim()) return;
    setIsSubmittingRemark(true);
    try {
      await onSaveRemark(fieldTitle, claimedVal, remarkText.trim());
      setActiveRemarkField(null);
      setRemarkText('');
    } finally {
      setIsSubmittingRemark(false);
    }
  };

  /* =========================================================================
     1. Personal Documents View (CNIC Back Left, CNIC Front Right, Other Certs)
     ========================================================================= */
  if (activeTab === 'PERSONAL_DOCUMENTS') {
    return (
      <div className="space-y-4">
        {/* Header & Sub-Tab Switcher */}
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h3 className="font-orbitron flex items-center gap-2 text-base font-bold text-[#000000]">
              <CreditCard className="size-4 text-[#13c2b6]" />
              <span>Personal Documents Verification</span>
            </h3>
            <p className="text-xs text-[#666666]">
              High-resolution dual-side scan comparison against NADRA citizen
              repository
            </p>
          </div>

          <div className="flex items-center gap-2">
            <div className="flex rounded-[10px] border border-[#e5e5e5] bg-white p-0.5 shadow-2xs">
              <Button
                size="sm"
                variant={personalSubTab === 'cnic' ? 'default' : 'ghost'}
                onClick={() => setPersonalSubTab('cnic')}
                className={`h-7 rounded-[8px] px-3 text-xs font-semibold ${
                  personalSubTab === 'cnic'
                    ? 'bg-[#13c2b6] text-white shadow-xs'
                    : 'text-[#666666] hover:text-[#000000]'
                }`}
              >
                CNIC (Dual-Side)
              </Button>
              <Button
                size="sm"
                variant={personalSubTab === 'other_cert' ? 'default' : 'ghost'}
                onClick={() => setPersonalSubTab('other_cert')}
                className={`h-7 rounded-[8px] px-3 text-xs font-semibold ${
                  personalSubTab === 'other_cert'
                    ? 'bg-[#13c2b6] text-white shadow-xs'
                    : 'text-[#666666] hover:text-[#000000]'
                }`}
              >
                Other: Nikah / Disability Certificate
              </Button>
            </div>
            <Badge className="font-orbitron border-[#13c2b6]/30 bg-[#13c2b6]/10 text-xs font-bold text-[#009588]">
              CNIC: {application.personalDetails.cnic}
            </Badge>
          </div>
        </div>

        {personalSubTab === 'cnic' ? (
          /* Two-column card layout displaying CNIC Back (left) and CNIC Front (right) */
          <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
            {/* 1. CNIC BACK (LEFT) */}
            <Card className="overflow-hidden border-slate-200 bg-white shadow-2xs">
              <CardHeader className="flex flex-row items-center justify-between border-b border-slate-200 bg-slate-50 px-4 py-2.5">
                <div className="flex items-center gap-2">
                  <span className="text-xs font-bold text-slate-800">
                    CNIC Back (Address & Security Chip)
                  </span>
                  <Badge variant="outline" className="text-[10px]">
                    Left Card
                  </Badge>
                </div>

                {/* Interactive Zoom/Rotate & Magnifier Controls */}
                <div className="flex items-center gap-1">
                  <Button
                    size="sm"
                    variant={isMagnifierActive ? 'default' : 'outline'}
                    className={`h-7 gap-1 px-2 text-[11px] font-semibold transition-all ${
                      isMagnifierActive
                        ? 'border-none bg-[#13c2b6] text-white shadow-xs hover:bg-[#0fb2a6]'
                        : 'border-slate-200 text-slate-600 hover:text-slate-900'
                    }`}
                    onClick={() => setIsMagnifierActive(!isMagnifierActive)}
                    title="Toggle Forensic Loupe Magnifier"
                  >
                    <Search className="size-3" />
                    <span>Loupe: {isMagnifierActive ? 'Active' : 'Off'}</span>
                  </Button>

                  {/* Zoom Intensity Selector (shown when loupe is active) */}
                  {isMagnifierActive && (
                    <div className="flex items-center rounded-md border border-slate-200 bg-white p-0.5 shadow-2xs">
                      {[2, 2.5, 3, 4].map((z) => (
                        <button
                          key={z}
                          type="button"
                          onClick={() => setLoupeZoomLevel(z)}
                          title={`Set Loupe Zoom Intensity to ${z}x`}
                          className={`rounded px-1.5 py-0.5 font-mono text-[9px] font-bold transition-all ${
                            loupeZoomLevel === z
                              ? 'bg-[#13c2b6] text-white shadow-2xs'
                              : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
                          }`}
                        >
                          {z}x
                        </button>
                      ))}
                    </div>
                  )}

                  <Button
                    size="icon"
                    variant="outline"
                    className="size-7"
                    onClick={() =>
                      setCnicZoomBack((z) => Math.min(220, z + 20))
                    }
                    title="Zoom In (+)"
                  >
                    <ZoomIn className="size-3.5" />
                  </Button>
                  <Button
                    size="icon"
                    variant="outline"
                    className="size-7"
                    onClick={() => setCnicZoomBack((z) => Math.max(60, z - 20))}
                    title="Zoom Out (-)"
                  >
                    <ZoomOut className="size-3.5" />
                  </Button>
                  <Button
                    size="icon"
                    variant="outline"
                    className="size-7"
                    onClick={() => setCnicRotateBack((r) => (r + 90) % 360)}
                    title="Rotate 90°"
                  >
                    <RotateCw className="size-3.5" />
                  </Button>
                  <Button
                    size="sm"
                    variant="ghost"
                    className="h-7 px-2 text-[11px] text-slate-600"
                    onClick={() => {
                      setCnicZoomBack(100);
                      setCnicRotateBack(0);
                    }}
                  >
                    Reset
                  </Button>
                </div>
              </CardHeader>

              <CardContent className="relative flex min-h-[340px] items-center justify-center overflow-hidden bg-slate-900/5 p-4">
                <DocumentFileViewer
                  url={application.personalDocuments.cnicBackUrl}
                  title="CNIC Back • Address & Barcode Scan"
                  zoom={cnicZoomBack}
                  rotate={cnicRotateBack}
                  isMagnifierActive={isMagnifierActive}
                  loupeZoomLevel={loupeZoomLevel}
                  onZoomChange={setLoupeZoomLevel}
                  emptyMessage="No CNIC Back Scan Uploaded"
                  minHeight="min-h-[340px]"
                  frameHeight="h-[320px]"
                />
              </CardContent>
            </Card>

            {/* 2. CNIC FRONT (RIGHT) */}
            <Card className="overflow-hidden border-slate-200 bg-white shadow-2xs">
              <CardHeader className="flex flex-row items-center justify-between border-b border-slate-200 bg-slate-50 px-4 py-2.5">
                <div className="flex items-center gap-2">
                  <span className="text-xs font-bold text-slate-800">
                    CNIC Front (Identity & Bio-Photo)
                  </span>
                  <Badge variant="outline" className="text-[10px]">
                    Right Card
                  </Badge>
                </div>

                {/* Interactive Zoom/Rotate & Magnifier Controls */}
                <div className="flex items-center gap-1">
                  <Button
                    size="sm"
                    variant={isMagnifierActive ? 'default' : 'outline'}
                    className={`h-7 gap-1 px-2 text-[11px] font-semibold transition-all ${
                      isMagnifierActive
                        ? 'border-none bg-[#13c2b6] text-white shadow-xs hover:bg-[#0fb2a6]'
                        : 'border-slate-200 text-slate-600 hover:text-slate-900'
                    }`}
                    onClick={() => setIsMagnifierActive(!isMagnifierActive)}
                    title="Toggle Forensic Loupe Magnifier"
                  >
                    <Search className="size-3" />
                    <span>Loupe: {isMagnifierActive ? 'Active' : 'Off'}</span>
                  </Button>

                  {/* Zoom Intensity Selector (shown when loupe is active) */}
                  {isMagnifierActive && (
                    <div className="flex items-center rounded-md border border-slate-200 bg-white p-0.5 shadow-2xs">
                      {[2, 2.5, 3, 4].map((z) => (
                        <button
                          key={z}
                          type="button"
                          onClick={() => setLoupeZoomLevel(z)}
                          title={`Set Loupe Zoom Intensity to ${z}x`}
                          className={`rounded px-1.5 py-0.5 font-mono text-[9px] font-bold transition-all ${
                            loupeZoomLevel === z
                              ? 'bg-[#13c2b6] text-white shadow-2xs'
                              : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
                          }`}
                        >
                          {z}x
                        </button>
                      ))}
                    </div>
                  )}

                  <Button
                    size="icon"
                    variant="outline"
                    className="size-7"
                    onClick={() =>
                      setCnicZoomFront((z) => Math.min(220, z + 20))
                    }
                    title="Zoom In (+)"
                  >
                    <ZoomIn className="size-3.5" />
                  </Button>
                  <Button
                    size="icon"
                    variant="outline"
                    className="size-7"
                    onClick={() =>
                      setCnicZoomFront((z) => Math.max(60, z - 20))
                    }
                    title="Zoom Out (-)"
                  >
                    <ZoomOut className="size-3.5" />
                  </Button>
                  <Button
                    size="icon"
                    variant="outline"
                    className="size-7"
                    onClick={() => setCnicRotateFront((r) => (r + 90) % 360)}
                    title="Rotate 90°"
                  >
                    <RotateCw className="size-3.5" />
                  </Button>
                  <Button
                    size="sm"
                    variant="ghost"
                    className="h-7 px-2 text-[11px] text-slate-600"
                    onClick={() => {
                      setCnicZoomFront(100);
                      setCnicRotateFront(0);
                    }}
                  >
                    Reset
                  </Button>
                </div>
              </CardHeader>

              <CardContent className="relative flex min-h-[340px] items-center justify-center overflow-hidden bg-slate-900/5 p-4">
                <DocumentFileViewer
                  url={application.personalDocuments.cnicFrontUrl}
                  title="CNIC Front • Identity & Photo Scan"
                  zoom={cnicZoomFront}
                  rotate={cnicRotateFront}
                  isMagnifierActive={isMagnifierActive}
                  loupeZoomLevel={loupeZoomLevel}
                  onZoomChange={setLoupeZoomLevel}
                  emptyMessage="No CNIC Front Scan Uploaded"
                  minHeight="min-h-[340px]"
                  frameHeight="h-[320px]"
                />
              </CardContent>
            </Card>
          </div>
        ) : (
          /* Other: Nikah or Disability Certificate View */
          <Card className="overflow-hidden border-slate-200 bg-white shadow-2xs">
            <CardHeader className="flex flex-row items-center justify-between border-b border-slate-200 bg-slate-50 px-4 py-2.5">
              <span className="text-xs font-bold text-slate-800">
                Official Supporting Document: Registered Nikah Nama / Nadra
                Verification Slip
              </span>

              <div className="flex items-center gap-1">
                <Button
                  size="sm"
                  variant={isMagnifierActive ? 'default' : 'outline'}
                  className={`h-7 gap-1 px-2 text-[11px] font-semibold transition-all ${
                    isMagnifierActive
                      ? 'border-none bg-[#13c2b6] text-white shadow-xs hover:bg-[#0fb2a6]'
                      : 'border-slate-200 text-slate-600 hover:text-slate-900'
                  }`}
                  onClick={() => setIsMagnifierActive(!isMagnifierActive)}
                  title="Toggle Forensic Loupe Magnifier"
                >
                  <Search className="size-3" />
                  <span>Loupe: {isMagnifierActive ? 'Active' : 'Off'}</span>
                </Button>

                {/* Zoom Intensity Selector (shown when loupe is active) */}
                {isMagnifierActive && (
                  <div className="flex items-center rounded-md border border-slate-200 bg-white p-0.5 shadow-2xs">
                    {[2, 2.5, 3, 4].map((z) => (
                      <button
                        key={z}
                        type="button"
                        onClick={() => setLoupeZoomLevel(z)}
                        title={`Set Loupe Zoom Intensity to ${z}x`}
                        className={`rounded px-1.5 py-0.5 font-mono text-[9px] font-bold transition-all ${
                          loupeZoomLevel === z
                            ? 'bg-[#13c2b6] text-white shadow-2xs'
                            : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
                        }`}
                      >
                        {z}x
                      </button>
                    ))}
                  </div>
                )}

                <Button
                  size="icon"
                  variant="outline"
                  className="size-7"
                  onClick={() => setOtherCertZoom((z) => Math.min(220, z + 20))}
                  title="Zoom In"
                >
                  <ZoomIn className="size-3.5" />
                </Button>
                <Button
                  size="icon"
                  variant="outline"
                  className="size-7"
                  onClick={() => setOtherCertZoom((z) => Math.max(60, z - 20))}
                  title="Zoom Out"
                >
                  <ZoomOut className="size-3.5" />
                </Button>
                <Button
                  size="icon"
                  variant="outline"
                  className="size-7"
                  onClick={() => setOtherCertRotate((r) => (r + 90) % 360)}
                  title="Rotate 90°"
                >
                  <RotateCw className="size-3.5" />
                </Button>
                <Button
                  size="sm"
                  variant="ghost"
                  className="h-7 px-2 text-[11px] text-slate-600"
                  onClick={() => {
                    setOtherCertZoom(100);
                    setOtherCertRotate(0);
                  }}
                >
                  Reset
                </Button>
              </div>
            </CardHeader>

            <CardContent className="relative flex min-h-[440px] items-center justify-center overflow-hidden bg-slate-900/5 p-6">
              <DocumentFileViewer
                url={application.personalDocuments.nikahOrDisabilityCertificateUrl}
                title="Supporting Certificate • Nikah Nama / Nadra Verification / Disability"
                zoom={otherCertZoom}
                rotate={otherCertRotate}
                isMagnifierActive={isMagnifierActive}
                loupeZoomLevel={loupeZoomLevel}
                onZoomChange={setLoupeZoomLevel}
                emptyMessage="No Nikah Nama or Disability Certificate Uploaded"
                minHeight="min-h-[440px]"
                frameHeight="h-[420px]"
              />
            </CardContent>
          </Card>
        )}
      </div>
    );
  }

  /* =========================================================================
     2. Academic Documents (50/50 Split-Screen Inspection View)
     ========================================================================= */
  if (!activeRecord) {
    return (
      <div className="rounded-xl border border-slate-200 bg-white p-12 text-center">
        <p className="text-sm font-semibold text-slate-700">
          No academic qualification record attached for this category.
        </p>
      </div>
    );
  }

  // Structured key-value verification fields matching prompt specifications:
  // Full Name, Father Name, Degree Title, Registration / Roll No, Passing Year, Total Marks, Obtained Marks, CGPA/Division
  const academicFields = [
    { label: 'Full Name', value: application.personalDetails.fullName },
    { label: 'Father Name', value: application.personalDetails.fatherName },
    { label: 'Degree Title', value: activeRecord.degreeTitle },
    {
      label: 'Registration / Roll No',
      value: `${activeRecord.registrationNo} / Roll: ${activeRecord.rollNo}`,
    },
    { label: 'Passing Year', value: String(activeRecord.passingYear) },
    {
      label: 'Total Marks',
      value: String(activeRecord.totalMarks),
    },
    {
      label: 'Obtained Marks',
      value: String(activeRecord.obtainedMarks),
    },
    { label: 'CGPA/Division', value: activeRecord.cgpaOrDivision },
  ];

  return (
    <div
      className={`space-y-4 ${
        isFullScreen ? 'fixed inset-0 z-50 overflow-y-auto bg-white p-6' : ''
      }`}
    >
      <div className="flex items-center justify-between">
        <div>
          <h3 className="font-orbitron flex items-center gap-2 text-base font-bold text-[#000000]">
            <Award className="size-4 text-[#13c2b6]" />
            <span>{activeRecord.levelLabel} Verification</span>
          </h3>
          <p className="text-xs text-[#666666]">
            Side-by-side comparative inspection between Claimed Database Values
            (Left) and High-Res Official Scan (Right)
          </p>
        </div>

        <Button
          variant="outline"
          size="sm"
          onClick={() => setIsFullScreen(!isFullScreen)}
          className="h-8 gap-1.5 border-slate-200 text-xs font-semibold text-slate-700 hover:bg-slate-50"
        >
          {isFullScreen ? (
            <Minimize2 className="size-3.5" />
          ) : (
            <Maximize2 className="size-3.5" />
          )}
          <span>
            {isFullScreen ? 'Exit Full Screen' : 'Full Screen Compare'}
          </span>
        </Button>
      </div>

      {/* 50/50 Split-Screen Inspection View */}
      <div className="grid grid-cols-1 items-start gap-5 lg:grid-cols-2">
        {/* Left Pane: Structured Extracted & Claimed Text Data Table */}
        <Card className="overflow-hidden border-slate-200 bg-white shadow-2xs">
          <CardHeader className="border-b border-slate-200 bg-slate-50 px-4 py-3">
            <div className="flex items-center justify-between">
              <span className="text-xs font-bold tracking-wide text-slate-900 uppercase">
                Left Pane: Claimed Text Data
              </span>
              <Badge
                variant="outline"
                className="bg-white font-mono text-[10px] font-semibold text-slate-700"
              >
                Key-Value Audit Table
              </Badge>
            </div>
          </CardHeader>

          <CardContent className="divide-y divide-slate-100 p-0 text-xs">
            {academicFields.map((field) => {
              const isEditing = activeRemarkField === field.label;
              const existingRemarks = application.remarks.filter(
                (r) => r.fieldTitle.toLowerCase() === field.label.toLowerCase()
              );

              return (
                <div
                  key={field.label}
                  className={`p-3.5 transition-colors ${
                    existingRemarks.length > 0
                      ? 'bg-amber-50/60'
                      : 'hover:bg-slate-50/70'
                  }`}
                >
                  <div className="flex items-start justify-between gap-3">
                    <div className="flex-1 space-y-1">
                      <div className="text-[11px] font-semibold tracking-wider text-slate-500 uppercase">
                        {field.label}
                      </div>
                      <div className="font-mono text-sm font-bold text-slate-900">
                        {field.value}
                      </div>

                      {/* Display attached remarks if any */}
                      {existingRemarks.map((rem) => (
                        <div
                          key={rem.id}
                          className="mt-1.5 space-y-0.5 rounded-lg border border-amber-300 bg-amber-100/80 p-2 text-xs font-medium text-amber-950 shadow-2xs"
                        >
                          <div className="flex items-center justify-between text-[10px] font-bold text-amber-900">
                            <span>
                              Remark by {rem.authorName} ({rem.authorRole})
                            </span>
                            <span>
                              {new Date(rem.createdAt).toLocaleDateString()}
                            </span>
                          </div>
                          <div>&ldquo;{rem.comment}&rdquo;</div>
                        </div>
                      ))}
                    </div>

                    {/* Inline Add Remark / Flag Toggle */}
                    {!isReadOnly ? (
                      <Button
                        size="sm"
                        variant="outline"
                        onClick={() => {
                          if (isEditing) {
                            setActiveRemarkField(null);
                          } else {
                            setActiveRemarkField(field.label);
                            setRemarkText('');
                          }
                        }}
                        className="h-7 shrink-0 gap-1 border-slate-200 px-2.5 text-[11px] font-semibold text-slate-700 hover:bg-emerald-50 hover:text-emerald-800"
                      >
                        <Plus className="size-3" />
                        <span>{isEditing ? 'Cancel' : 'Add Remark / Flag'}</span>
                      </Button>
                    ) : (
                      <Badge
                        variant="outline"
                        className="text-[10px] text-slate-400 border-slate-200"
                      >
                        <Lock className="size-2.5 mr-1 text-slate-400" />
                        Read-only
                      </Badge>
                    )}
                  </div>

                  {/* Inline Remark Input Toggle Box */}
                  {isEditing && (
                    <div className="mt-2.5 space-y-2 border-t border-slate-200 pt-2.5">
                      <Input
                        placeholder={`Enter observation for ${field.label} (e.g. Total marks on transcript is 620 instead of 650)...`}
                        value={remarkText}
                        onChange={(e) => setRemarkText(e.target.value)}
                        className="h-8 border-slate-300 bg-white text-xs focus:border-[#13c2b6]"
                        autoFocus
                      />
                      <div className="flex justify-end gap-2">
                        <Button
                          size="sm"
                          variant="ghost"
                          onClick={() => setActiveRemarkField(null)}
                          className="h-7 text-xs"
                        >
                          Cancel
                        </Button>
                        <Button
                          size="sm"
                          onClick={() =>
                            handleInlineRemarkSubmit(field.label, field.value)
                          }
                          disabled={!remarkText.trim() || isSubmittingRemark}
                          className="h-7 rounded-[8px] bg-[#13c2b6] text-xs font-semibold text-white hover:bg-[#0fb2a6]"
                        >
                          {isSubmittingRemark ? 'Saving...' : 'Save Remark'}
                        </Button>
                      </div>
                    </div>
                  )}
                </div>
              );
            })}
          </CardContent>
        </Card>

        {/* Right Pane: High-Resolution Scanned Document Viewer */}
        <Card className="sticky top-44 overflow-hidden border-slate-200 bg-white shadow-2xs">
          <CardHeader className="space-y-2.5 border-b border-slate-200 bg-slate-50 px-4 py-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-xs font-bold tracking-wide text-slate-900 uppercase">
                Right Pane: Scanned Document Viewer
              </span>
              {/* Document Sub-tabs: Marksheet / Transcript, Degree Certificate, Provisional Certificate */}
              <div className="flex items-center gap-1 rounded-md border border-slate-200 bg-white p-0.5 shadow-2xs">
                <Button
                  size="sm"
                  variant={
                    academicDocSubTab === 'marksheet' ? 'default' : 'ghost'
                  }
                  onClick={() => setAcademicDocSubTab('marksheet')}
                  className={`h-6 px-2 text-[10px] font-semibold ${
                    academicDocSubTab === 'marksheet'
                      ? 'bg-[#13c2b6] text-white shadow-xs'
                      : 'text-slate-600'
                  }`}
                >
                  Marksheet / Transcript
                </Button>
                <Button
                  size="sm"
                  variant={academicDocSubTab === 'degree' ? 'default' : 'ghost'}
                  onClick={() => setAcademicDocSubTab('degree')}
                  className={`h-6 px-2 text-[10px] font-semibold ${
                    academicDocSubTab === 'degree'
                      ? 'bg-[#13c2b6] text-white shadow-xs'
                      : 'text-slate-600'
                  }`}
                >
                  Degree Certificate
                </Button>
                <Button
                  size="sm"
                  variant={
                    academicDocSubTab === 'provisional' ? 'default' : 'ghost'
                  }
                  onClick={() => setAcademicDocSubTab('provisional')}
                  className={`h-6 px-2 text-[10px] font-semibold ${
                    academicDocSubTab === 'provisional'
                      ? 'bg-[#13c2b6] text-white shadow-xs'
                      : 'text-slate-600'
                  }`}
                >
                  Provisional Certificate
                </Button>
              </div>
            </div>

            {/* Canvas Zoom & Rotate Controls */}
            <div className="flex items-center justify-between pt-1 text-xs">
              <span className="flex items-center gap-1.5 font-mono text-[11px] text-slate-500">
                <Move className="size-3 text-slate-400" />
                <span>
                  Zoom: {academicZoom}% | Rotation: {academicRotate}°
                </span>
              </span>
              <div className="flex items-center gap-1">
                <Button
                  size="sm"
                  variant={isMagnifierActive ? 'default' : 'outline'}
                  className={`h-7 gap-1 px-2 text-[11px] font-semibold transition-all ${
                    isMagnifierActive
                      ? 'border-none bg-[#13c2b6] text-white shadow-xs hover:bg-[#0fb2a6]'
                      : 'border-slate-200 text-slate-600 hover:text-slate-900'
                  }`}
                  onClick={() => setIsMagnifierActive(!isMagnifierActive)}
                  title="Toggle Forensic Loupe Magnifier"
                >
                  <Search className="size-3" />
                  <span>Loupe: {isMagnifierActive ? 'Active' : 'Off'}</span>
                </Button>

                {/* Zoom Intensity Selector (shown when loupe is active) */}
                {isMagnifierActive && (
                  <div className="flex items-center rounded-md border border-slate-200 bg-white p-0.5 shadow-2xs">
                    {[2, 2.5, 3, 4].map((z) => (
                      <button
                        key={z}
                        type="button"
                        onClick={() => setLoupeZoomLevel(z)}
                        title={`Set Loupe Zoom Intensity to ${z}x`}
                        className={`rounded px-1.5 py-0.5 font-mono text-[9px] font-bold transition-all ${
                          loupeZoomLevel === z
                            ? 'bg-[#13c2b6] text-white shadow-2xs'
                            : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
                        }`}
                      >
                        {z}x
                      </button>
                    ))}
                  </div>
                )}

                <Button
                  size="icon"
                  variant="outline"
                  className="size-7"
                  onClick={() => setAcademicZoom((z) => Math.min(240, z + 20))}
                  title="Zoom In (+)"
                >
                  <ZoomIn className="size-3.5" />
                </Button>
                <Button
                  size="icon"
                  variant="outline"
                  className="size-7"
                  onClick={() => setAcademicZoom((z) => Math.max(50, z - 20))}
                  title="Zoom Out (-)"
                >
                  <ZoomOut className="size-3.5" />
                </Button>
                <Button
                  size="icon"
                  variant="outline"
                  className="size-7"
                  onClick={() => setAcademicRotate((r) => (r + 90) % 360)}
                  title="Rotate 90°"
                >
                  <RotateCw className="size-3.5" />
                </Button>
                <Button
                  size="sm"
                  variant="ghost"
                  className="h-7 px-2 text-[11px] text-slate-600"
                  onClick={() => {
                    setAcademicZoom(100);
                    setAcademicRotate(0);
                  }}
                >
                  Reset
                </Button>
              </div>
            </div>
          </CardHeader>

          {/* High-Resolution Document Canvas */}
          <CardContent className="relative flex min-h-[540px] items-center justify-center overflow-hidden bg-slate-900/5 p-4">
            <DocumentFileViewer
              url={
                academicDocSubTab === 'marksheet'
                  ? activeRecord.documents.marksheetUrl
                  : academicDocSubTab === 'degree'
                    ? activeRecord.documents.degreeUrl
                    : activeRecord.documents.provisionalUrl ||
                      activeRecord.documents.degreeUrl
              }
              title={`${activeRecord.boardOrUniversity} • ${academicDocSubTab === 'marksheet' ? 'Official Transcript / Marksheet' : academicDocSubTab === 'degree' ? 'Degree Certificate' : 'Provisional Certificate'}`}
              zoom={academicZoom}
              rotate={academicRotate}
              isMagnifierActive={isMagnifierActive}
              loupeZoomLevel={loupeZoomLevel}
              onZoomChange={setLoupeZoomLevel}
              emptyMessage={`No ${academicDocSubTab === 'marksheet' ? 'Transcript / Marksheet' : 'Degree Certificate'} Scan Uploaded for ${activeRecord.levelLabel}`}
              minHeight="min-h-[540px]"
              frameHeight="h-[520px]"
            />
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
