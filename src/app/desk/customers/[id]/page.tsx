import type { Metadata } from "next";
import { inlineIssues } from "@/lib/issues";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Plus } from "lucide-react";
import { CustomerForm } from "@/components/desk/customer-form";
import { ActionForm, SubmitButton } from "@/components/ui/action-form";
import { ButtonLink } from "@/components/ui/button";
import { Card, CardHeader, EmptyState, PageHeader } from "@/components/ui/card";
import { StagePill } from "@/components/ui/status";
import { fmtDate, fmtDateTime, formatINR } from "@/lib/utils";
import { deleteCustomer, updateCustomer } from "@/server/actions/customers";
import { getActor } from "@/server/access";
import { DESK_ROLES } from "@/lib/permissions";
import { getCustomer } from "@/server/queries/customers";

export const metadata: Metadata = { title: "Customer" };

export default async function CustomerPage({ params }: PageProps<"/desk/customers/[id]">) {
  await getActor(...DESK_ROLES);
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/i.test(id)) notFound();
  const c = await getCustomer(id);
  if (!c) notFound();
  const spent = c.tickets.filter((t) => t.stage === "delivered").reduce((a, t) => a + (t.finalAmount ?? t.estimatedCost ?? 0), 0);

  return (
    <>
      <Link href="/desk/customers" className="text-[13px] text-muted hover:text-ink">← Customers</Link>
      <div className="mt-3">
        <PageHeader
          title={c.name}
          description={
            <span className="font-mono">
              {c.mobile}
              {c.altMobile ? ` · ${c.altMobile}` : ""}
            </span>
          }
          actions={
            <ButtonLink href={`/desk/tickets/new?mobile=${c.mobile}`}>
              <Plus className="size-4" /> New job sheet
            </ButtonLink>
          }
        />
      </div>

      <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_380px]">
        <Card className="overflow-hidden">
          <CardHeader
            title="Job sheets"
            description={`${c.tickets.length} total · customer since ${fmtDate(c.createdAt)}${spent ? ` · ${formatINR(spent)} billed` : ""}`}
          />
          {c.tickets.length ? (
            <ul className="divide-y divide-line/80 border-t border-line/80">
              {c.tickets.map((t) => (
                <li key={t.id}>
                  <Link href={`/desk/tickets/${t.id}`} className="flex items-center justify-between gap-4 px-6 py-3.5 hover:bg-canvas/70">
                    <div className="min-w-0">
                      <p className="text-[14px] font-medium">{t.brand} {t.deviceType} {t.model}</p>
                      <p className="truncate text-[12px] text-muted">
                        <span className="font-mono">{t.jobSheetNo}</span> · {t.branch.name} · {fmtDateTime(t.receivedAt)} · {inlineIssues(t.problemReported)}
                      </p>
                    </div>
                    <StagePill stage={t.stage} />
                  </Link>
                </li>
              ))}
            </ul>
          ) : (
            <EmptyState title="No job sheets yet" />
          )}
        </Card>

        <div className="flex flex-col gap-6">
          <Card>
            <CardHeader title="Details" />
            <div className="px-6 pb-6">
              <CustomerForm
                action={updateCustomer.bind(null, c.id)}
                values={{ name: c.name, mobile: c.mobile, altMobile: c.altMobile, notes: c.notes }}
                submitLabel="Save"
              />
            </div>
          </Card>
          <Card>
            <CardHeader title="Delete customer" description="Hides the customer. Job sheet history is kept." />
            <div className="px-6 pb-6">
              <ActionForm action={deleteCustomer.bind(null, c.id)} confirm={`Delete ${c.name}? Their job sheet history is kept.`}>
                <SubmitButton variant="danger" size="sm">Delete customer</SubmitButton>
              </ActionForm>
            </div>
          </Card>
        </div>
      </div>
    </>
  );
}
