'use client';

import * as React from 'react';
import Link from 'next/link';
import { useParams, useRouter } from 'next/navigation';
import { ArrowLeft, RefreshCw, FileSearch, Lock } from 'lucide-react';
import { PortalHeader } from '@/components/layout/PortalHeader';
import { StickyPersonalComparison } from '@/components/verification/StickyPersonalComparison';
import {
  CategoryTabBar,
  DocumentCategoryTab,
} from '@/components/verification/CategoryTabBar';
import { DocumentInspectionView } from '@/components/verification/DocumentInspectionView';
import { ConsolidatedCommentsAndActionFooter } from '@/components/verification/ConsolidatedCommentsAndActionFooter';
import { FieldRemark, HECApplication, RoleType } from '@/types/workflow';
import { workflowEngine } from '@/services/workflowEngine';
import { useAppStore } from '@/store/use-app-store';
import { getStoredUser } from '@/services/auth';
import { Button } from '@/components/ui/button';
import { StatusPill } from '@/components/ui/status-pill';

export default function ApplicationDetailPage() {
  const params = useParams<{ id: string }>();
  const router = useRouter();
  const { activeRole, dualRoleSubRole } = useAppStore();

  const effectiveRole: RoleType =
    activeRole === 'ROLE_DUAL_STAFF' ? dualRoleSubRole : activeRole;

  const [application, setApplication] = React.useState<HECApplication | null>(
    null
  );
  const [isLoading, setIsLoading] = React.useState(true);
  const [activeTab, setActiveTab] =
    React.useState<DocumentCategoryTab>('DEGREE_16');
  const [isRefreshingNadra, setIsRefreshingNadra] = React.useState(false);

  const loadApplication = React.useCallback(async () => {
    if (!params.id) return;
    try {
      const data = await workflowEngine.getApplicationById(params.id);
      setApplication(data);
    } catch (err) {
      console.error('Failed to load application:', err);
    }
  }, [params.id]);

  React.useEffect(() => {
    let isMounted = true;
    if (!params.id) return;

    workflowEngine
      .getApplicationById(params.id)
      .then((data) => {
        if (isMounted) {
          setApplication(data);
          setIsLoading(false);

          // Dynamically default to the highest target academic degree present in JSON
          if (data) {
            const hasDeg16 = data.academicRecords.some(
              (r) => r.level === 'DEGREE_16_YEAR'
            );
            const hasDeg14 = data.academicRecords.some(
              (r) => r.level === 'DEGREE_14_YEAR'
            );
            if (hasDeg16) {
              setActiveTab('DEGREE_16');
            } else if (hasDeg14) {
              setActiveTab('DEGREE_14');
            } else if (data.academicRecords.length > 0) {
              const first = data.academicRecords[0].level;
              setActiveTab(
                first === 'SSC'
                  ? 'SSC'
                  : first === 'HSSC'
                    ? 'HSSC'
                    : 'PERSONAL_DOCUMENTS'
              );
            } else {
              setActiveTab('PERSONAL_DOCUMENTS');
            }
          }
        }
      })
      .catch((err) => {
        console.error('Failed to load application:', err);
        if (isMounted) {
          setIsLoading(false);
        }
      });

    return () => {
      isMounted = false;
    };
  }, [params.id]);

  const currentUser = React.useMemo(() => getStoredUser(), []);

  const isFinalized = React.useMemo(() => {
    if (!application) return false;
    return ['ATTESTED_COMPLETED', 'REJECTED', 'TERMINATED'].includes(
      application.currentState
    );
  }, [application]);

  // Determine stage activity for the current effective role
  const isStageActiveForRole = React.useMemo(() => {
    if (!application || isFinalized) return false;
    if (effectiveRole === 'ROLE_HEC_MANAGER') return true;

    switch (effectiveRole) {
      case 'ROLE_HEC_SCRUTINY':
        return ['PENDING_SCRUTINY', 'IN_SCRUTINY'].includes(
          application.currentState
        );
      case 'ROLE_CONTROLLER_L1':
        return ['PENDING_CONTROLLER_L1', 'IN_CONTROLLER_L1'].includes(
          application.currentState
        );
      case 'ROLE_CONTROLLER_L2':
        return ['PENDING_CONTROLLER_L2', 'IN_CONTROLLER_L2'].includes(
          application.currentState
        );
      case 'ROLE_HEC_ATTESTATION':
        return ['PENDING_ATTESTATION', 'IN_ATTESTATION'].includes(
          application.currentState
        );
      default:
        return false;
    }
  }, [effectiveRole, application, isFinalized]);

  const isAssignedToOtherOfficer = React.useMemo(() => {
    if (!application || !currentUser) return false;
    if (effectiveRole === 'ROLE_HEC_MANAGER') return false;
    if (!application.assignedUserId) return false;
    return String(application.assignedUserId) !== String(currentUser.id);
  }, [application, currentUser, effectiveRole]);

  const isReadOnly =
    isFinalized || isAssignedToOtherOfficer || !isStageActiveForRole;

  const handleNadraRefresh = async () => {
    if (!application) return;
    setIsRefreshingNadra(true);
    try {
      await workflowEngine.refreshFromNadra(application.id);
      await loadApplication();
    } finally {
      setIsRefreshingNadra(false);
    }
  };

  const handleInlineRemarkSave = async (
    fieldTitle: string,
    claimedVal: string,
    comment: string,
    remarkId?: string,
    categoryOverride?: FieldRemark['category']
  ) => {
    if (!application) return;
    const officerName = currentUser
      ? currentUser.full_name || currentUser.username || 'Reviewing Officer'
      : 'Active Reviewer';

    const category: FieldRemark['category'] =
      categoryOverride ||
      (activeTab === 'SSC'
        ? 'SSC Certificate'
        : activeTab === 'HSSC'
          ? 'HSSC Certificate'
          : activeTab === 'DEGREE_14'
            ? 'Degree (14 Year)'
            : activeTab === 'DEGREE_16'
              ? 'Degree (16 Year)'
              : 'Personal Details');

    await workflowEngine.saveFieldRemark(application.id, {
      id: remarkId,
      category,
      fieldTitle,
      claimedValue: claimedVal,
      comment,
      severity: 'discrepancy',
      authorRole: effectiveRole,
      authorName: officerName,
      stage: application.currentState,
    });
    await loadApplication();
  };

  const handleInlineRemarkDelete = async (remarkId: string) => {
    if (!application) return;
    await workflowEngine.deleteFieldRemark(
      application.id,
      remarkId,
      effectiveRole
    );
    await loadApplication();
  };

  if (isLoading) {
    return (
      <div className="flex min-h-screen flex-col bg-[#ffffff] text-slate-900">
        <PortalHeader />
        <div className="flex flex-1 flex-col items-center justify-center gap-3 p-8">
          <RefreshCw className="size-8 animate-spin text-[#13c2b6]" />
          <p className="text-sm font-medium text-[#666666]">
            Retrieving candidate dossier from WIRE human-task store...
          </p>
        </div>
      </div>
    );
  }

  if (!application) {
    return (
      <div className="flex min-h-screen flex-col bg-[#ffffff] text-slate-900">
        <PortalHeader />
        <div className="mx-auto flex max-w-md flex-1 flex-col items-center justify-center gap-4 p-8 text-center">
          <FileSearch className="size-12 text-[#666666]" />
          <h2 className="font-orbitron text-xl font-bold text-[#000000]">
            Application Not Found
          </h2>
          <p className="text-xs text-[#666666]">
            No active application matches identifier &ldquo;{params.id}&rdquo;
            in the current workflow database.
          </p>
          <Button
            onClick={() => router.push('/dashboard')}
            className="rounded-[10px] bg-[#13c2b6] text-xs font-semibold text-white hover:bg-[#0fb2a6]"
          >
            Return to Dashboard Queue
          </Button>
        </div>
      </div>
    );
  }

  return (
    <div className="flex min-h-screen flex-col bg-[#ffffff] text-slate-900">
      {/* Top Header Bar */}
      <PortalHeader />

      {/* Sticky Personal Comparison Cards (Persistent Across Scroll) */}
      <StickyPersonalComparison
        application={application}
        onAddRemark={(field, claim, comment, remarkId) =>
          handleInlineRemarkSave(
            field,
            claim,
            comment || `Observation flagged on ${field}: Claimed "${claim}"`,
            remarkId,
            'Personal Details'
          )
        }
        onDeleteRemark={handleInlineRemarkDelete}
        effectiveRole={effectiveRole}
        onNadraRefresh={handleNadraRefresh}
        isRefreshingNadra={isRefreshingNadra}
        isReadOnly={isReadOnly}
      />

      {/* Main Workspace Body */}
      <main className="mx-auto w-full max-w-7xl flex-1 space-y-6 px-4 py-6 sm:px-6 lg:px-8">
        {/* Back Link & Header Breadcrumbs */}
        <div className="flex items-center justify-between">
          <Link
            href="/dashboard"
            className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#666666] transition-colors hover:text-[#13c2b6]"
          >
            <ArrowLeft className="size-3.5" />
            <span>Back to Queue</span>
          </Link>

          <div className="flex items-center gap-2">
            <span className="font-mono text-xs text-slate-500">
              Case Status:
            </span>
            <StatusPill status={application.semanticStatus} />
          </div>
        </div>

        {/* Read-Only Status Banner */}
        {isReadOnly && (
          <div className="flex items-center gap-2.5 rounded-xl border border-amber-300 bg-amber-50 p-3.5 text-xs font-medium text-amber-900 shadow-xs">
            <Lock className="size-4 shrink-0 text-amber-600" />
            <span>
              <strong>Read-Only Mode:</strong>{' '}
              {isFinalized
                ? `This application is finalized (${application.currentState}). All actions and checklist fields are locked.`
                : isAssignedToOtherOfficer
                  ? `This application is currently assigned to ${application.assignedUserName || `Officer #${application.assignedUserId}`}. You can inspect documents in view-only mode.`
                  : `This application is currently at stage ${application.currentState} (routed to another department). It will become editable when assigned to your queue.`}
            </span>
          </div>
        )}

        {/* Document Category Navigation Bar */}
        <CategoryTabBar
          application={application}
          activeTab={activeTab}
          onTabChange={setActiveTab}
        />

        {/* Adaptive Document Viewer & Verification Workspace */}
        {activeTab === 'COMMENTS_TRAIL' ? (
          <ConsolidatedCommentsAndActionFooter
            application={application}
            onRemarkUpdated={loadApplication}
            isReadOnly={isReadOnly}
          />
        ) : (
          <div className="space-y-8">
            {application.uploadedDocuments?.some(
              (doc) => doc.storageDisk === 'minio'
            ) && (
              <div
                role="alert"
                className="rounded-xl border border-amber-300 bg-amber-50 p-4 text-sm text-amber-900"
              >
                <strong>Legacy MinIO documents:</strong> This application
                contains files from the retired MinIO storage. Those documents
                are unavailable until migrated or uploaded again to Ceph.
              </div>
            )}
            <DocumentInspectionView
              application={application}
              activeTab={activeTab}
              onSaveRemark={handleInlineRemarkSave}
              onDeleteRemark={handleInlineRemarkDelete}
              effectiveRole={effectiveRole}
              isReadOnly={isReadOnly}
            />

            {/* Quick access to Comments Trail & Action panel */}
            <div className="border-t border-slate-200 pt-4">
              <ConsolidatedCommentsAndActionFooter
                application={application}
                onRemarkUpdated={loadApplication}
                isReadOnly={isReadOnly}
              />
            </div>
          </div>
        )}
      </main>
    </div>
  );
}
