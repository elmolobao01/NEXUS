import "../admin/globals.css";
import SingleTab from "./single-tab";
import { requireAuthenticatedUser } from "./auth-guard";

export default async function PortalLayout({ children }) {
  await requireAuthenticatedUser([
    "CLIENT_ADMIN",
    "MANAGER",
    "SUPERVISOR",
    "OPERATOR",
    "VIEWER",
  ]);
  return <SingleTab>{children}</SingleTab>;
}
