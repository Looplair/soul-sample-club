import { EmailsDashboard } from "@/components/admin/EmailsDashboard";

export const dynamic = "force-dynamic";
export const metadata = { title: "Emails | Soul Sample Club Admin" };

export default function AdminEmailsPage() {
  return (
    <div className="space-y-8">
      <div>
        <h1 className="text-h1 text-snow mb-2">Release emails</h1>
        <p className="text-body-lg text-snow/60">The OUT NOW email for each pack: send it, schedule it, keep it as a Klaviyo draft, or let autopilot do it.</p>
      </div>
      <EmailsDashboard />
    </div>
  );
}
