export function expireAuthSession() {
  if (!localStorage.getItem("lb_token")) return;

  localStorage.removeItem("lb_token");
  localStorage.removeItem("lb_user");
  window.dispatchEvent(new Event("lb-auth-expired"));
}
