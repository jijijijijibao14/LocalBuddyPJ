import { useEffect, useState } from "react";
import { ArrowRight, LogOut, ShieldCheck, UserRound } from "lucide-react";
import { Link, useLocation, useNavigate } from "react-router-dom";
import { useTranslation } from "react-i18next";
import api from "../services/api";
import { disconnectSocket } from "../utils/socket";

function isProfileComplete(user) {
  return Boolean(
    user.fullName?.trim() &&
      user.phone?.trim() &&
      user.city?.trim() &&
      user.bio?.trim() &&
      user.languages?.length > 0 &&
      (user.role !== "local" || user.interests?.length > 0),
  );
}

function getRequirements(user) {
  return [
    ...(user.role === "local" && !isProfileComplete(user)
      ? [{ key: "profile", to: "/profile", icon: UserRound }]
      : []),
    ...(user.kycStatus !== "Verified"
      ? [{ key: "identity", to: "/local-safety-ekyc", icon: ShieldCheck }]
      : []),
  ];
}

export default function AccountRequirementsGate({ children, restrictedContent }) {
  const { t } = useTranslation("ekyc");
  const { t: tCommon } = useTranslation("common");
  const location = useLocation();
  const navigate = useNavigate();
  const token = localStorage.getItem("lb_token");
  const [attempt, setAttempt] = useState(0);
  const [result, setResult] = useState({ token: null, status: "loading" });

  function logout() {
    disconnectSocket();
    localStorage.removeItem("lb_token");
    localStorage.removeItem("lb_user");
    window.dispatchEvent(new Event("lb-auth-change"));
    navigate("/", { replace: true });
  }

  useEffect(() => {
    if (!token) {
      setResult({ token: null, status: "anonymous" });
      return undefined;
    }

    let active = true;
    api
      .get("/users/me")
      .then(({ data }) => {
        if (!active) return;
        const user = data.user;
        if (!user) throw new Error(t("loadError"));
        let oldUser = {};
        try {
          oldUser = JSON.parse(localStorage.getItem("lb_user") || "{}");
        } catch {
          oldUser = {};
        }
        localStorage.setItem("lb_user", JSON.stringify({ ...oldUser, ...user }));
        setResult({ token, status: "ready", user });
      })
      .catch((error) => {
        if (active) setResult({ token, status: "error", error });
      });

    const refresh = () => setAttempt((value) => value + 1);
    window.addEventListener("lb-auth-change", refresh);
    window.addEventListener("focus", refresh);
    return () => {
      active = false;
      window.removeEventListener("lb-auth-change", refresh);
      window.removeEventListener("focus", refresh);
    };
  }, [token, attempt, t]);

  if (!token) return children;
  if (result.token !== token || result.status === "loading") {
    return (
      <main className="container-page py-12" role="status">
        <p>{t("checkingStatus")}</p>
        <button type="button" className="btn-light mt-4" onClick={logout}>
          <LogOut size={15} /> {tCommon("logout")}
        </button>
      </main>
    );
  }
  if (result.status === "error") {
    return (
      <main className="container-page py-12">
        <p className="rounded-xl bg-rose-50 p-4 text-sm text-rose-700" role="alert">
          {result.error?.response?.data?.message || t("loadError")}
        </p>
        <div className="mt-3 flex gap-3">
          <button
            type="button"
            className="btn-light"
            onClick={() => setAttempt((value) => value + 1)}
          >
            {t("retry")}
          </button>
          <button type="button" className="btn-light" onClick={logout}>
            <LogOut size={15} /> {tCommon("logout")}
          </button>
        </div>
      </main>
    );
  }

  const user = result.user;
  const requirements = ["local", "traveler"].includes(user.role)
    ? getRequirements(user)
    : [];
  if (!requirements.length) return children;

  const canCompleteRequirements = requirements.some(
    (requirement) => requirement.to === location.pathname,
  );
  const isHomepage = location.pathname === "/"
    || (user.role === "local" && location.pathname === "/local-dashboard")
    || (user.role === "traveler" && location.pathname === "/dashboard");
  const notices = requirements.map((requirement) => {
    const Icon = requirement.icon;
    return (
      <Link
        key={requirement.key}
        to={requirement.to}
        className="group flex items-start gap-4 rounded-2xl border border-amber-200 bg-amber-50 p-4 text-left transition hover:border-amber-400 hover:bg-amber-100"
      >
        <span className="rounded-xl bg-white p-3 text-amber-700 shadow-sm">
          <Icon size={22} />
        </span>
        <span className="min-w-0 flex-1">
          <span className="block font-extrabold text-amber-950">
            {t(`requirements.${requirement.key}.title`)}
          </span>
          <span className="mt-1 block text-sm leading-5 text-amber-900">
            {t(`requirements.${requirement.key}.description`)}
          </span>
          <span className="mt-3 inline-flex items-center gap-1 text-sm font-bold text-amber-800">
            {t(`requirements.${requirement.key}.action`)}
            <ArrowRight size={15} className="transition group-hover:translate-x-1" />
          </span>
        </span>
      </Link>
    );
  });

  if (canCompleteRequirements || isHomepage) {
    if (restrictedContent) {
      return restrictedContent({
        notices,
        logout,
        logoutLabel: tCommon("logout"),
        title: t("mandatoryTitle"),
      });
    }
    return (
      <>
        <aside
          className="border-b border-amber-200 bg-amber-50 px-4 py-3"
          aria-label={t("mandatoryTitle")}
        >
          <div className="container-page">
            <p className="mb-2 text-sm font-extrabold text-amber-950">
              {t("mandatoryTitle")}
            </p>
            <div className="grid gap-2 sm:grid-cols-2">{notices}</div>
          </div>
        </aside>
        {children}
      </>
    );
  }

  return (
    <main className="min-h-screen bg-slate-50 px-4 py-12">
      <section className="mx-auto max-w-2xl">
        <div className="rounded-3xl border border-slate-200 bg-white p-6 shadow-sm sm:p-9">
          <p className="eyebrow">{t("mandatoryEyebrow")}</p>
          <h1 className="mt-2 text-2xl font-black text-navy sm:text-3xl">
            {t("mandatoryTitle")}
          </h1>
          <p className="mt-3 text-sm leading-6 text-slate-600">
            {t("mandatoryDescription")}
          </p>
          <div className="mt-6 grid gap-3">{notices}</div>
          <button type="button" className="btn-light mt-6" onClick={logout}>
            <LogOut size={15} /> {tCommon("logout")}
          </button>
        </div>
      </section>
    </main>
  );
}
