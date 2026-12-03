import { createElement, Fragment } from "react";
import SessionRenewal from "./session-renewal";
import { requireAuthenticatedUser } from "./auth-guard";

export default async function AdminLayout({ children }) {
  await requireAuthenticatedUser(["NEXUS_ROOT", "NEXUS_ADMIN"]);
  return createElement(Fragment, null, createElement(SessionRenewal), children);
}
