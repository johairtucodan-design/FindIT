import Link from "@/app/app-link";
import { Icon } from "@/app/glyph";
import WorkflowForm from "@/app/workflow-form";
import { requireUser } from "@/lib/auth";
import { signOut } from "../auth/actions";
import { changePassword, saveProfile } from "./actions";

export const metadata = { title: "FindIT | Account" };

export default async function Account() {
  const { client, user } = await requireUser();
  const { data: profile, error } = await client.from("profiles").select("full_name,phone").eq("id", user.id).maybeSingle();
  if (error) throw new Error("Unable to load your account.");
  const name = profile?.full_name || "FindIT user";
  return <div className="account-page">
    <header className="account-head">
      <span className="account-avatar" aria-hidden="true">{(profile?.full_name || user.email || "?").slice(0, 1).toUpperCase()}</span>
      <div><p className="eyebrow">Account</p><h1 className="page-title">{name}</h1><p className="muted">{user.email}</p></div>
    </header>
    <nav className="account-links" aria-label="Your activity">
      <Link className="panel" href="/my"><Icon name="archive" size={18}/> My reports <Icon name="arrow" size={16}/></Link>
      <Link className="panel" href="/claims"><Icon name="key" size={18}/> My claims <Icon name="arrow" size={16}/></Link>
    </nav>
    <section className="panel" aria-labelledby="profile-title">
      <h2 id="profile-title" className="text-xl font-bold">Profile</h2>
      <WorkflowForm action={saveProfile} label="Save profile">
        <label className="auth-field"><span>Full name</span><input name="full_name" autoComplete="name" required maxLength={150} defaultValue={profile?.full_name ?? ""}/></label>
        <label className="auth-field"><span>Phone number</span><input name="phone" type="tel" autoComplete="tel" maxLength={40} defaultValue={profile?.phone ?? ""} placeholder="09xx xxx xxxx"/><span className="report-hint">Used on your new reports so station staff can reach you. Without it they use your email.</span></label>
      </WorkflowForm>
    </section>
    <section className="panel" aria-labelledby="password-title">
      <h2 id="password-title" className="text-xl font-bold">Password</h2>
      <WorkflowForm action={changePassword} label="Change password">
        <label className="auth-field"><span>Current password</span><input name="current" type="password" autoComplete="current-password" required/></label>
        <label className="auth-field"><span>New password</span><input name="password" type="password" autoComplete="new-password" required minLength={8}/></label>
        <label className="auth-field"><span>Confirm new password</span><input name="confirm" type="password" autoComplete="new-password" required minLength={8}/></label>
      </WorkflowForm>
    </section>
    <form action={signOut}><button className="button secondary">Sign out</button></form>
  </div>;
}
