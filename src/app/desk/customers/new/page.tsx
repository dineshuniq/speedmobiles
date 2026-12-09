import type { Metadata } from "next";
import { CustomerForm } from "@/components/desk/customer-form";
import { Card, PageHeader } from "@/components/ui/card";
import { createCustomer } from "@/server/actions/customers";
import { getActor } from "@/server/access";
import { DESK_ROLES } from "@/lib/permissions";

export const metadata: Metadata = { title: "New customer" };

export default async function NewCustomerPage() {
  await getActor(...DESK_ROLES);
  return (
    <div className="mx-auto max-w-2xl">
      <PageHeader title="New customer" description="Most customers are added at intake — use this for walk-in enquiries." />
      <Card className="p-6 sm:p-7">
        <CustomerForm action={createCustomer} submitLabel="Create customer" />
      </Card>
    </div>
  );
}
