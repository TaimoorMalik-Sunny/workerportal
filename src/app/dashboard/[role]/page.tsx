'use client';

import * as React from 'react';
import { useParams, useRouter } from 'next/navigation';
import { PortalHeader } from '@/components/layout/PortalHeader';
import { PortalSidebar } from '@/components/layout/PortalSidebar';
import { KpiStrip } from '@/components/dashboard/KpiStrip';
import { AssessmentChart } from '@/components/dashboard/AssessmentChart';
import { VolumeDonutChart } from '@/components/dashboard/VolumeDonutChart';
import { ApplicationsTable } from '@/components/dashboard/ApplicationsTable';
import { useAppStore } from '@/store/use-app-store';
import { ROLE_PROFILES } from '@/config/roles';
import { RoleType, HECApplication, DashboardMetrics } from '@/types/workflow';
import { workflowEngine } from '@/services/workflowEngine';
import { Badge } from '@/components/ui/badge';
import { getStoredUser, WorkerUser } from '@/services/auth';
import { Building2 } from 'lucide-react';

// Map slug variants to canonical RoleType
const ROLE_SLUG_MAP: Record<string, RoleType> = {
  manager: 'ROLE_HEC_MANAGER',
  'hec-manager': 'ROLE_HEC_MANAGER',
  ROLE_HEC_MANAGER: 'ROLE_HEC_MANAGER',

  scrutiny: 'ROLE_HEC_SCRUTINY',
  'hec-scrutiny': 'ROLE_HEC_SCRUTINY',
  ROLE_HEC_SCRUTINY: 'ROLE_HEC_SCRUTINY',

  'controller-l1': 'ROLE_CONTROLLER_L1',
  controller1: 'ROLE_CONTROLLER_L1',
  ROLE_CONTROLLER_L1: 'ROLE_CONTROLLER_L1',

  'controller-l2': 'ROLE_CONTROLLER_L2',
  controller2: 'ROLE_CONTROLLER_L2',
  ROLE_CONTROLLER_L2: 'ROLE_CONTROLLER_L2',

  attestation: 'ROLE_HEC_ATTESTATION',
  'hec-attestation': 'ROLE_HEC_ATTESTATION',
  ROLE_HEC_ATTESTATION: 'ROLE_HEC_ATTESTATION',

  'dual-role': 'ROLE_DUAL_STAFF',
  dual: 'ROLE_DUAL_STAFF',
  ROLE_DUAL_STAFF: 'ROLE_DUAL_STAFF',
};

export default function RoleDashboardPage() {
  const params = useParams();
  const router = useRouter();
  const roleSlug = typeof params.role === 'string' ? params.role : '';

  const matchedRole: RoleType =
    ROLE_SLUG_MAP[roleSlug.toLowerCase()] ||
    ROLE_SLUG_MAP[roleSlug] ||
    'ROLE_HEC_SCRUTINY';

  const { activeRole, setActiveRole, dualRoleSubRole } = useAppStore();

  const [applications, setApplications] = React.useState<HECApplication[]>([]);
  const [metrics, setMetrics] = React.useState<DashboardMetrics | null>(null);
  const [isMetricsLoading, setIsMetricsLoading] = React.useState(true);
  const [isTableLoading, setIsTableLoading] = React.useState(true);
  const [universities, setUniversities] = React.useState<
    Array<{ id: string; name: string; short_code: string }>
  >([]);
  const [selectedUniversityId, setSelectedUniversityId] =
    React.useState<string>('');
  const [isUniReady, setIsUniReady] = React.useState(false);
  const [currentUser, setCurrentUser] = React.useState<WorkerUser | null>(null);

  // If role is manager, redirect to the rich manager workspace
  React.useEffect(() => {
    if (matchedRole === 'ROLE_HEC_MANAGER') {
      router.replace('/dashboard/manager?tab=overview');
    } else if (matchedRole !== activeRole) {
      setActiveRole(matchedRole);
    }
  }, [matchedRole, activeRole, setActiveRole, router]);

  // Load universities and initialize user & selected university
  React.useEffect(() => {
    let isMounted = true;
    const user = getStoredUser();
    setCurrentUser(user);

    workflowEngine
      .getUniversities(
        matchedRole === 'ROLE_CONTROLLER_L1' ||
          matchedRole === 'ROLE_CONTROLLER_L2'
      )
      .then((list) => {
        if (!isMounted) return;
        setUniversities(list);

        // HEC officers see the national queue by default; backend enforces controller scope.
        if (
          matchedRole === 'ROLE_HEC_SCRUTINY' ||
          matchedRole === 'ROLE_HEC_ATTESTATION' ||
          matchedRole === 'ROLE_DUAL_STAFF'
        ) {
          setSelectedUniversityId('');
          return;
        }
        const storedUniId = localStorage.getItem('hec_selected_university_id');
        if (storedUniId && list.some((u) => u.id === storedUniId)) {
          setSelectedUniversityId(storedUniId);
        } else if (
          user?.university_id &&
          list.some((u) => u.id === user.university_id)
        ) {
          setSelectedUniversityId(user.university_id);
        } else if (list.length > 0) {
          setSelectedUniversityId(list[0].id);
        }
      })
      .finally(() => {
        if (isMounted) {
          setIsUniReady(true);
        }
      });

    return () => {
      isMounted = false;
    };
  }, [matchedRole]);

  const effectiveRole: RoleType =
    activeRole === 'ROLE_DUAL_STAFF' ? dualRoleSubRole : activeRole;

  const requestSeqRef = React.useRef(0);

  const loadData = React.useCallback(() => {
    if (!isUniReady) return () => {};

    const seq = ++requestSeqRef.current;
    setIsMetricsLoading(true);
    setIsTableLoading(true);

    workflowEngine
      .getTasksByRole(
        effectiveRole,
        undefined,
        selectedUniversityId || undefined
      )
      .then((apps) => {
        if (requestSeqRef.current === seq) {
          setApplications(apps);
          setIsTableLoading(false);
        }
      })
      .catch((err) => {
        console.error('Error fetching table applications:', err);
        if (requestSeqRef.current === seq) {
          setIsTableLoading(false);
        }
      });

    workflowEngine
      .getDashboardMetrics(effectiveRole, selectedUniversityId || undefined)
      .then((kpis) => {
        if (requestSeqRef.current === seq) {
          setMetrics(kpis);
          setIsMetricsLoading(false);
        }
      })
      .catch((err) => {
        console.error('Error fetching dashboard metrics:', err);
        if (requestSeqRef.current === seq) {
          setIsMetricsLoading(false);
        }
      });

    return () => {
      requestSeqRef.current++;
    };
  }, [effectiveRole, selectedUniversityId, isUniReady]);

  React.useEffect(() => {
    const cleanup = loadData();
    return cleanup;
  }, [loadData]);

  const handleUniversityChange = (id: string) => {
    setSelectedUniversityId(id);
    if (id) {
      localStorage.setItem('hec_selected_university_id', id);
    } else {
      localStorage.removeItem('hec_selected_university_id');
    }
  };

  const profile = ROLE_PROFILES[effectiveRole] || ROLE_PROFILES[activeRole];

  return (
    <div className="flex min-h-screen flex-col bg-[#ffffff] text-slate-900">
      {/* Top Header Bar */}
      <PortalHeader />

      <div className="flex w-full flex-1">
        {/* Left Sidebar Navigation */}
        <PortalSidebar metrics={metrics} />

        {/* Main Dashboard Workspace */}
        <main className="mx-auto w-full max-w-7xl flex-1 space-y-6 overflow-hidden p-4 sm:p-6 lg:p-8">
          {/* Welcome & Role Context Banner styled with CEGA tokens */}
          <div className="cega-panel-shadow flex flex-col justify-between gap-4 rounded-2xl border border-[#e5e5e5] bg-[#ffffff] p-6 md:flex-row md:items-center">
            <div className="space-y-1.5">
              <div className="flex items-center gap-3">
                <h1 className="font-orbitron text-2xl font-bold tracking-tight text-[#000000] sm:text-3xl">
                  {profile.title}
                </h1>
                <Badge className="border-[#13c2b6]/30 bg-[#13c2b6]/10 font-mono text-[11px] font-semibold text-[#009588]">
                  {profile.badge}
                </Badge>
              </div>
              <p className="text-sm font-medium text-[#666666]">
                {profile.department} — {profile.description}
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-3">
              {/* University Context Selector (from University Module) */}
              <div className="flex items-center gap-2.5 rounded-xl border border-[#e5e5e5] bg-[#f8fafc] px-3.5 py-2 shadow-sm">
                <Building2 className="h-4 w-4 shrink-0 text-[#009588]" />
                <div className="flex flex-col">
                  <label
                    htmlFor="university-context-select"
                    className="text-[10px] font-bold tracking-wider text-[#666666] uppercase"
                  >
                    University
                  </label>
                  <select
                    id="university-context-select"
                    aria-label="Filter applications by university"
                    value={selectedUniversityId}
                    onChange={(e) => handleUniversityChange(e.target.value)}
                    className="font-orbitron max-w-[210px] cursor-pointer truncate bg-transparent pr-1 text-xs font-bold text-[#000000] outline-none sm:max-w-[260px]"
                  >
                    <option value="">All Universities</option>
                    {universities.map((uni) => (
                      <option key={uni.id} value={uni.id}>
                        {uni.name} ({uni.short_code})
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="rounded-xl border border-[#e5e5e5] bg-[#f8fafc] px-3.5 py-2 text-right shadow-sm">
                <span className="block text-[11px] font-semibold text-[#666666] uppercase">
                  Logged In As
                </span>
                <span className="font-orbitron text-xs font-bold text-[#000000]">
                  {currentUser?.full_name ||
                    currentUser?.username ||
                    profile.defaultUser.name}
                </span>
              </div>
            </div>
          </div>

          {/* Top KPI Metrics Strip (6 Cards) */}
          <section aria-label="Status Summary Metrics">
            <KpiStrip metrics={metrics} isLoading={isMetricsLoading} />
          </section>

          {/* Middle Analytics Grid: Assessment Chart & Volume Donut Chart */}
          <section
            aria-label="Application Volume & Analytics"
            className="grid grid-cols-1 gap-6 lg:grid-cols-12"
          >
            <div className="lg:col-span-8">
              <AssessmentChart metrics={metrics} isLoading={isMetricsLoading} />
            </div>
            <div className="lg:col-span-4">
              <VolumeDonutChart
                metrics={metrics}
                isLoading={isMetricsLoading}
              />
            </div>
          </section>

          {/* Recent Applications Data Table */}
          <section aria-label="Recent Applications Queue">
            <ApplicationsTable
              applications={applications}
              isLoading={isTableLoading}
              onRefresh={loadData}
            />
          </section>
        </main>
      </div>
    </div>
  );
}
