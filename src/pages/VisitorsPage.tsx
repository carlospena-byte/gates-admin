/**
 * Visitors page — Today / Upcoming / Currently Inside / History, backed by
 * one residential-wide fetch (useVisitorManagerData) split into buckets
 * client-side, same convention as every other list page in the app.
 */

import { useMemo, useState } from "react";
import { IconChevronDown, IconDownload, IconRefresh } from "@tabler/icons-react";
import { AppSidebar } from "@/components/AppSidebar";
import { DatePicker } from "@/components/ui/date-picker";
import { fromIso, toIso } from "@/lib/date-iso";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { AddFrequentVisitSheet, type NewFrequentVisitFields } from "@/components/visitors/AddFrequentVisitSheet";
import { AddDeliveryVisitSheet, type NewDeliveryVisitFields } from "@/components/visitors/AddDeliveryVisitSheet";
import { VisitorTable } from "@/components/visitors/VisitorTable";
import { SecurityVisitorsView } from "@/components/visitors/security/SecurityVisitorsView";
import { hasDocument, matchesSearch, type DocFilter, type SecurityFilters } from "@/components/visitors/security/securityVisits";
import { STATUS_LABEL_KEYS, VISIT_TYPE_LABEL_KEYS } from "@/components/visitors/visitorLabels";
import { useI18n } from "@/i18n/useI18n";
import { useCreateIntent } from "@/lib/createIntent";
import { authService } from "@/services";
import { useSession } from "@/state/useSession";
import { canManageResidential } from "@/state/useAccess";
import { inviterName } from "@/lib/inviter";
import { getLocationFullPath } from "@/lib/locationHierarchy";
import { displayVisitType, type DisplayVisitType, isStandingFrequent, movementToHistoryRow, standingAppliesOn } from "@/lib/standingVisit";
import { useVisitorManagerData } from "@/hooks/useVisitorManagerData";
import type { ResidentialRole } from "@/types/database.types";
import type { ProviderKind, VisitorWithInviter } from "@/types/visitor.types";

type ActiveSheet = "frequent" | "delivery" | null;
const DELIVERY_MENU_KINDS: ProviderKind[] = ["delivery", "proveedor", "paqueteria"];
type VisitTypeFilter = DisplayVisitType | "all";
type VisitorsTab = "today" | "upcoming" | "inside" | "history" | "frequent";

function startOfDay(date: Date): Date {
  return new Date(date.getFullYear(), date.getMonth(), date.getDate());
}

function endOfDay(date: Date): Date {
  return new Date(date.getFullYear(), date.getMonth(), date.getDate(), 23, 59, 59, 999);
}

interface DateRange {
  from: Date;
  to: Date;
}

function defaultHistoryRange(): DateRange {
  const to = startOfDay(new Date());
  const from = new Date(to);
  from.setDate(from.getDate() - 7);
  return { from, to };
}

function csvCell(value: string): string {
  return `"${value.replace(/"/g, '""')}"`;
}

export function VisitorsPage({ residentialId, role }: { residentialId: string; role: ResidentialRole }) {
  const { t } = useI18n();
  const { session } = useSession();
  const canManage = canManageResidential(role);
  const canCheckInOut = canManage || role === "security";
  const [activeSheet, setActiveSheet] = useState<ActiveSheet>(null);
  useCreateIntent("visitor", () => setActiveSheet("frequent"));
  const [deliveryKind, setDeliveryKind] = useState<ProviderKind>("delivery");
  const [activeTab, setActiveTab] = useState<VisitorsTab>("today");
  const [visitTypeFilter, setVisitTypeFilter] = useState<VisitTypeFilter>("all");
  const [visitorQuery, setVisitorQuery] = useState("");
  const [invitedByQuery, setInvitedByQuery] = useState("");
  const [plateQuery, setPlateQuery] = useState("");
  // Guard view only: one search box (name, plate or unit) + document filter.
  const [searchQuery, setSearchQuery] = useState("");
  const [docFilter, setDocFilter] = useState<DocFilter>("all");
  const [unitQuery, setUnitQuery] = useState("");
  const [historyRange, setHistoryRange] = useState<DateRange>(defaultHistoryRange);

  const {
    visitors,
    units,
    locations,
    movements,
    staffRoles,
    isLoading,
    isSubmitting,
    reload,
    createFrequentVisit,
    createDeliveryVisit,
    deleteVisitor,
    uploadIdPhoto,
    checkIn,
    checkOut,
  } = useVisitorManagerData(residentialId);

  const unitLabelById = useMemo(
    () =>
      new Map(
        units.map((unit) => {
          const location = unit.location ? locations.find((l) => l.id === unit.location!.id) : null;
          const path = getLocationFullPath(location, locations);
          return [unit.id, path ? `${path} → ${unit.name}` : unit.name];
        }),
      ),
    [units, locations],
  );

  const filteredVisitors = useMemo(() => {
    const visitorQueryLower = visitorQuery.trim().toLowerCase();
    const invitedByQueryLower = invitedByQuery.trim().toLowerCase();
    const plateQueryLower = plateQuery.trim().toLowerCase();
    const unitQueryLower = unitQuery.trim().toLowerCase();

    return visitors.filter((visitor) => {
      if (visitTypeFilter !== "all" && displayVisitType(visitor) !== visitTypeFilter) return false;
      if (visitorQueryLower && !(visitor.name ?? "").toLowerCase().includes(visitorQueryLower)) return false;
      if (invitedByQueryLower && !`${inviterName(visitor) ?? ""} ${visitor.profiles?.email ?? ""}`.toLowerCase().includes(invitedByQueryLower))
        return false;
      if (plateQueryLower && !(visitor.plate ?? "").toLowerCase().includes(plateQueryLower)) return false;
      if (unitQueryLower && !(visitor.unit_id ? unitLabelById.get(visitor.unit_id) ?? "" : "").toLowerCase().includes(unitQueryLower))
        return false;
      if (!matchesSearch(visitor, searchQuery, units, locations)) return false;
      if (docFilter === "ready" && !hasDocument(visitor)) return false;
      if (docFilter === "missing" && hasDocument(visitor)) return false;
      return true;
    });
  }, [visitors, visitTypeFilter, visitorQuery, invitedByQuery, plateQuery, unitQuery, unitLabelById, searchQuery, docFilter, units, locations]);

  const buckets = useMemo(() => {
    const today: VisitorWithInviter[] = [];
    const upcoming: VisitorWithInviter[] = [];
    const inside: VisitorWithInviter[] = [];
    const history: VisitorWithInviter[] = [];
    const frequent: VisitorWithInviter[] = [];
    const todayStr = new Date().toDateString();
    const rangeStart = startOfDay(historyRange.from);
    const rangeEnd = endOfDay(historyRange.to);

    const now = new Date();
    const visitorById = new Map(filteredVisitors.map((v) => [v.id, v]));

    for (const visitor of filteredVisitors) {
      // Standing frequent visits are authorizations, not events: they get their
      // own tab and only surface in the operational ones when they matter now
      // (inside, or due today per their recurrence). Each arrival lands in
      // History through its access-log entry below.
      if (isStandingFrequent(visitor)) {
        frequent.push(visitor);
        if (visitor.status === "inside") inside.push(visitor);
        else if (standingAppliesOn(visitor, now)) today.push(visitor);
        continue;
      }
      if (visitor.status === "inside") {
        inside.push(visitor);
      } else if (
        visitor.status === "completed" ||
        visitor.status === "cancelled" ||
        visitor.status === "rejected" ||
        visitor.status === "expired"
      ) {
        const validUntil = new Date(visitor.valid_until);
        if (validUntil >= rangeStart && validUntil <= rangeEnd) {
          history.push(visitor);
        }
      } else if (new Date(visitor.valid_from).toDateString() === todayStr) {
        today.push(visitor);
      } else {
        upcoming.push(visitor);
      }
    }

    for (const log of movements) {
      const visitor = visitorById.get(log.visitor_id);
      if (!visitor || !log.checked_out_at) continue;
      const left = new Date(log.checked_out_at);
      if (left >= rangeStart && left <= rangeEnd) history.push(movementToHistoryRow(visitor, log));
    }

    return { today, upcoming, inside, history, frequent };
  }, [filteredVisitors, historyRange, movements]);

  const lastMovementByVisitor = useMemo(() => {
    const map = new Map<string, string>();
    // movements arrive newest-first, so the first entry per visitor wins.
    for (const log of movements) {
      if (log.checked_in_at && !map.has(log.visitor_id)) map.set(log.visitor_id, log.checked_in_at);
    }
    return map;
  }, [movements]);

  const handleExportHistory = () => {
    const header = [
      t("visitors.table.visitor"),
      t("visitors.table.type"),
      t("common.unit"),
      t("visitors.table.invitedBy"),
      t("visitors.table.plate"),
      t("visitors.table.validUntil"),
      t("common.status"),
    ];

    const rows = buckets.history.map((visitor) => [
      visitor.name ?? t("visitors.table.pendingRegistration"),
      t(VISIT_TYPE_LABEL_KEYS[displayVisitType(visitor)]),
      (visitor.unit_id ? unitLabelById.get(visitor.unit_id) : null) ?? "",
      inviterName(visitor) ?? "",
      visitor.plate ?? "",
      new Date(visitor.valid_until).toLocaleString(),
      t(STATUS_LABEL_KEYS[visitor.status]),
    ]);

    const csv = [header, ...rows].map((row) => row.map(csvCell).join(",")).join("\n");
    const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = `visitors-history-${new Date().toISOString().slice(0, 10)}.csv`;
    link.click();
    URL.revokeObjectURL(url);
  };

  const handleCreateFrequent = async (fields: NewFrequentVisitFields): Promise<boolean> =>
    createFrequentVisit({ ...fields, invitedBy: session?.user?.id ?? null });

  const handleCreateDelivery = async (fields: NewDeliveryVisitFields): Promise<boolean> =>
    createDeliveryVisit({ ...fields, invitedBy: session?.user?.id ?? null });

  const tableProps = {
    units,
    staffRoles,
    locations,
    isLoading,
    isSubmitting,
    canManage,
    canCheckInOut,
    onCheckIn: checkIn,
    onCheckOut: checkOut,
    onDelete: deleteVisitor,
    onUploadIdPhoto: uploadIdPhoto,
  };

  if (role === "security") {
    const filters: SecurityFilters = { type: visitTypeFilter, invitedBy: invitedByQuery, doc: docFilter };
    return (
      <>
      <SecurityVisitorsView
        residentialId={residentialId}
        userEmail={session?.user?.email}
        buckets={buckets}
        units={units}
        locations={locations}
        staffRoles={staffRoles}
        isLoading={isLoading}
        isSubmitting={isSubmitting}
        canCreate={canCheckInOut}
        canCheckInOut={canCheckInOut}
        search={searchQuery}
        onSearchChange={setSearchQuery}
        filters={filters}
        onFiltersChange={(next) => {
          setVisitTypeFilter(next.type);
          setInvitedByQuery(next.invitedBy);
          setDocFilter(next.doc);
        }}
        historyRange={historyRange}
        onHistoryRangeChange={setHistoryRange}
        onNew={() => setActiveSheet("frequent")}
        onCheckIn={checkIn}
        onCheckOut={checkOut}
        onUploadIdPhoto={uploadIdPhoto}
        onSignOut={() => authService.signOut()}
      />
      <AddFrequentVisitSheet
        open={activeSheet === "frequent"}
        onOpenChange={(open) => setActiveSheet(open ? "frequent" : null)}
        units={units}
        locations={locations}
        isSubmitting={isSubmitting}
        onCreate={handleCreateFrequent}
      />
      </>
    );
  }

  return (
    <div className="min-h-screen">
      <AppSidebar userEmail={session?.user?.email} residentialId={residentialId} role={role} onSignOut={() => authService.signOut()} showUserMenu />

      <div className="lg:pl-64">
        <div className="mx-auto max-w-7xl px-4 py-6 sm:px-6">
          <Card>
            <CardHeader className="flex flex-col gap-3 space-y-0 sm:flex-row sm:items-center sm:justify-between">
              <div>
                <CardTitle>{t("visitors.title")}</CardTitle>
                <CardDescription>{t("visitors.description")}</CardDescription>
              </div>
              <div className="flex gap-2">
                <Button variant="outline" size="icon" aria-label={t("common.refresh")} onClick={reload} disabled={isLoading}>
                  <IconRefresh className="h-4 w-4" />
                </Button>
                {canManage && (
                  <DropdownMenu>
                    <DropdownMenuTrigger asChild>
                      <Button>
                        {t("visitors.add")}
                        <IconChevronDown className="ml-1 h-4 w-4" />
                      </Button>
                    </DropdownMenuTrigger>
                    <DropdownMenuContent align="end">
                      <DropdownMenuItem onClick={() => setActiveSheet("frequent")}>
                        {t("visitors.menu.visit")}
                      </DropdownMenuItem>
                      {DELIVERY_MENU_KINDS.map((kind) => (
                        <DropdownMenuItem
                          key={kind}
                          onClick={() => {
                            setDeliveryKind(kind);
                            setActiveSheet("delivery");
                          }}
                        >
                          {t(`visitors.delivery.type.${kind}`)}
                        </DropdownMenuItem>
                      ))}
                    </DropdownMenuContent>
                  </DropdownMenu>
                )}
              </div>
            </CardHeader>
            <CardContent>
              <div className="mb-4 grid grid-cols-2 gap-2 sm:flex sm:flex-wrap sm:items-end">
                <Select value={visitTypeFilter} onValueChange={(value) => setVisitTypeFilter(value as VisitTypeFilter)}>
                  <SelectTrigger label={t("visitors.filters.typeLabel")} className="w-full sm:w-48">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="all">{t("visitors.filters.typeAll")}</SelectItem>
                    <SelectItem value="visit">{t("visitors.type.visit")}</SelectItem>
                    <SelectItem value="frequent">{t("visitors.type.frequent")}</SelectItem>
                    <SelectItem value="delivery">{t("visitors.type.delivery")}</SelectItem>
                    <SelectItem value="fastlane">{t("visitors.type.fastlane")}</SelectItem>
                    <SelectItem value="gate">{t("visitors.type.gate")}</SelectItem>
                  </SelectContent>
                </Select>
                <Input
                  label={t("visitors.filters.visitorLabel")}
                  placeholder={t("visitors.filters.visitorPlaceholder")}
                  value={visitorQuery}
                  onChange={(e) => setVisitorQuery(e.target.value)}
                  className="min-w-0 sm:flex-1 sm:min-w-[160px]"
                />
                <Input
                  label={t("visitors.filters.invitedByLabel")}
                  placeholder={t("visitors.filters.invitedByPlaceholder")}
                  value={invitedByQuery}
                  onChange={(e) => setInvitedByQuery(e.target.value)}
                  className="min-w-0 sm:flex-1 sm:min-w-[160px]"
                />
                <Input
                  label={t("visitors.filters.unitLabel")}
                  placeholder={t("visitors.filters.unitPlaceholder")}
                  value={unitQuery}
                  onChange={(e) => setUnitQuery(e.target.value)}
                  className="min-w-0 sm:flex-1 sm:min-w-[160px]"
                />
                <Input
                  label={t("visitors.filters.plateLabel")}
                  placeholder={t("visitors.filters.platePlaceholder")}
                  value={plateQuery}
                  onChange={(e) => setPlateQuery(e.target.value)}
                  className="min-w-0 sm:flex-1 sm:min-w-[160px]"
                />
              </div>

              <Tabs value={activeTab} onValueChange={(value) => setActiveTab(value as VisitorsTab)}>
                <TabsList>
                  <TabsTrigger value="today">{t("visitors.tabs.today", { count: buckets.today.length })}</TabsTrigger>
                  <TabsTrigger value="upcoming">
                    {t("visitors.tabs.upcoming", { count: buckets.upcoming.length })}
                  </TabsTrigger>
                  <TabsTrigger value="inside">{t("visitors.tabs.inside", { count: buckets.inside.length })}</TabsTrigger>
                  <TabsTrigger value="history">{t("visitors.tabs.historyPlain")}</TabsTrigger>
                  <TabsTrigger value="frequent">
                    {t("visitors.tabs.frequent", { count: buckets.frequent.length })}
                  </TabsTrigger>
                </TabsList>

                <TabsContent value="today" className="pt-4">
                  <VisitorTable showStatus={false} visitors={buckets.today} emptyMessage={t("visitors.empty.today")} {...tableProps} />
                </TabsContent>
                <TabsContent value="upcoming" className="pt-4">
                  <VisitorTable showStatus={false} visitors={buckets.upcoming} emptyMessage={t("visitors.empty.upcoming")} {...tableProps} />
                </TabsContent>
                <TabsContent value="inside" className="pt-4">
                  <VisitorTable showStatus={false} visitors={buckets.inside} emptyMessage={t("visitors.empty.inside")} {...tableProps} />
                </TabsContent>
                <TabsContent value="history" className="pt-4">
                  <div className="mb-4 flex flex-wrap items-end justify-between gap-2">
                    <DatePicker
                      mode="range"
                      label={t("visitors.history.dateRangeLabel")}
                      value={{ from: toIso(historyRange.from), to: toIso(historyRange.to) }}
                      onChange={(range) => {
                        const from = fromIso(range.from);
                        const to = fromIso(range.to);
                        if (from && to) setHistoryRange({ from, to });
                      }}
                      className="w-full sm:max-w-xs"
                    />
                    <Button variant="outline" onClick={handleExportHistory} disabled={buckets.history.length === 0}>
                      <IconDownload className="mr-1 h-4 w-4" />
                      {t("visitors.history.export")}
                    </Button>
                  </div>
                  <VisitorTable visitors={buckets.history} emptyMessage={t("visitors.empty.history")} {...tableProps} />
                </TabsContent>
                <TabsContent value="frequent" className="pt-4">
                  <VisitorTable
                    variant="frequent"
                    lastMovementByVisitor={lastMovementByVisitor}
                    visitors={buckets.frequent}
                    emptyMessage={t("visitors.empty.frequent")}
                    {...tableProps}
                  />
                </TabsContent>
              </Tabs>
            </CardContent>
          </Card>
        </div>
      </div>

      <AddFrequentVisitSheet
        open={activeSheet === "frequent"}
        onOpenChange={(open) => setActiveSheet(open ? "frequent" : null)}
        units={units}
        locations={locations}
        isSubmitting={isSubmitting}
        onCreate={handleCreateFrequent}
      />
      <AddDeliveryVisitSheet
        key={deliveryKind}
        initialKind={deliveryKind}
        open={activeSheet === "delivery"}
        onOpenChange={(open) => setActiveSheet(open ? "delivery" : null)}
        units={units}
        locations={locations}
        isSubmitting={isSubmitting}
        onCreate={handleCreateDelivery}
      />
    </div>
  );
}
