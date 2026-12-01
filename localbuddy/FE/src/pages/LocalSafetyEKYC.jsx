import { useEffect, useRef, useState } from "react";
import { Link, useLocation } from "react-router-dom";
import {
  ShieldCheck,
  LockKeyhole,
  CheckCircle2,
  Clock3,
  XCircle,
  AlertCircle,
  ExternalLink,
  RefreshCw,
  ArrowLeft,
} from "lucide-react";
import { useTranslation } from "react-i18next";
import api from "../services/api";

const STATUS_STYLE = {
  "Not Started": "bg-slate-100 text-slate-700",
  Pending: "bg-amber-100 text-amber-800",
  Verified: "bg-emerald-100 text-emerald-800",
  Rejected: "bg-rose-100 text-rose-800",
  "Manual Review": "bg-blue-100 text-blue-800",
};

export default function LocalSafetyEKYC() {
  const { t } = useTranslation("ekyc");
  const location = useLocation();
  const [kycStatus, setKycStatus] = useState("Not Started");
  const [verification, setVerification] = useState(null);
  const [role, setRole] = useState("local");
  const [consent, setConsent] = useState(false);
  const [loading, setLoading] = useState(true);
  const [starting, setStarting] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState("");
  const observedKycStatus = useRef("Not Started");

  function applyStatus(data) {
    const nextStatus = data.kycStatus || "Not Started";
    const statusChanged = observedKycStatus.current !== nextStatus;
    observedKycStatus.current = nextStatus;
    setKycStatus(nextStatus);
    setRole(data.role || "local");
    setVerification(data.verification || null);
    setError("");
    if (statusChanged) {
      window.dispatchEvent(new Event("lb-auth-change"));
    }
  }

  async function requestNativeCameraPermission() {
    const bridge = window.ReactNativeWebView;
    // Browser users get the normal browser camera permission prompt on Idswyft.
    if (!bridge?.postMessage) return true;

    return new Promise((resolve) => {
      let settled = false;
      let timer;
      const finish = (granted) => {
        if (settled) return;
        settled = true;
        window.removeEventListener("localbuddy-native-camera-permission", onResult);
        window.clearTimeout(timer);
        resolve(granted);
      };
      const onResult = (event) => finish(event.detail?.granted === true);

      window.addEventListener("localbuddy-native-camera-permission", onResult);
      timer = window.setTimeout(() => finish(false), 20000);
      bridge.postMessage(JSON.stringify({ type: "LOCALBUDDY_EKYC_CAMERA_PERMISSION" }));
    });
  }

  async function refreshStatus(showSpinner = false) {
    if (showSpinner) setRefreshing(true);
    try {
      const { data } = await api.get("/users/me/kyc/status");
      applyStatus(data);
    } catch (requestError) {
      setError(requestError.response?.data?.message || t("loadError"));
    } finally {
      setLoading(false);
      if (showSpinner) setRefreshing(false);
    }
  }

  useEffect(() => {
    let active = true;
    let timer;

    const load = async () => {
      try {
        const { data } = await api.get("/users/me/kyc/status");
        if (!active) return;
        applyStatus(data);
        if (data.kycStatus !== "Pending" && timer) {
          window.clearInterval(timer);
          timer = null;
        }
      } catch (requestError) {
        if (active) {
          setError(requestError.response?.data?.message || t("loadError"));
        }
      } finally {
        if (active) setLoading(false);
      }
    };

    load();
    timer = window.setInterval(load, 15000);

    return () => {
      active = false;
      if (timer) window.clearInterval(timer);
    };
  }, [t]);

  async function startVerification() {
    if (!consent || starting) return;

    setStarting(true);
    setError("");

    try {
      // Ask the native app for camera access only after the user has explicitly
      // accepted the eKYC consent checkbox.
      const cameraAllowed = await requestNativeCameraPermission();
      if (!cameraAllowed) {
        throw new Error(t("cameraPermissionRequired"));
      }

      const { data } = await api.post("/users/me/kyc/initialize");
      if (!data.verificationUrl) {
        throw new Error(t("startError"));
      }

      // Idswyft returns the user to this page after the hosted flow.
      const returnUrl = new URL("/local-safety-ekyc", window.location.origin);
      returnUrl.searchParams.set("kyc_return", "1");
      const requestedReturnTo = location.state?.returnTo || new URLSearchParams(location.search).get("returnTo");
      if (requestedReturnTo?.startsWith("/") && !requestedReturnTo.startsWith("//")) {
        returnUrl.searchParams.set("returnTo", requestedReturnTo);
      }

      const hostedUrl = new URL(data.verificationUrl);
      hostedUrl.searchParams.set("redirect_url", returnUrl.toString());

      window.location.assign(hostedUrl.toString());
    } catch (requestError) {
      setError(requestError.response?.data?.message || requestError.message || t("startError"));
      setStarting(false);
    }
  }

  const statusText = {
    "Not Started": t("statusNotStarted"),
    Pending: t("statusPending"),
    Verified: t("statusVerified"),
    Rejected: t("statusRejected"),
    "Manual Review": t("statusManualReview"),
  }[kycStatus] || kycStatus;

  const isVerified = kycStatus === "Verified";
  const requestedReturnTo = location.state?.returnTo || new URLSearchParams(location.search).get("returnTo");
  const backTo = requestedReturnTo?.startsWith("/") && !requestedReturnTo.startsWith("//")
    ? requestedReturnTo
    : role === "traveler" ? "/dashboard" : "/local-dashboard";
  const statusIcon = isVerified
    ? CheckCircle2
    : kycStatus === "Pending"
      ? Clock3
      : kycStatus === "Rejected"
        ? XCircle
        : kycStatus === "Manual Review"
          ? AlertCircle
          : ShieldCheck;
  const StatusIcon = statusIcon;

  return (
    <div className="container-page py-8">
      <Link
        to={backTo}
        className="mb-5 inline-flex items-center gap-2 text-sm font-bold text-brand"
      >
        <ArrowLeft size={16} />
        {requestedReturnTo ? t("backBuddy") : role === "traveler" ? t("backTraveler") : t("backLocal")}
      </Link>

      <div className="mx-auto max-w-4xl">
        {(location.state?.verificationRequired || new URLSearchParams(location.search).get("kyc_return") === "1") && !isVerified && (
          <div className="mb-4 rounded-xl bg-amber-50 p-4 text-sm text-amber-900" role="alert">
            {t("travelerVerificationRequired")}
          </div>
        )}

        <section className="overflow-hidden rounded-3xl bg-gradient-to-r from-blue-700 to-emerald-600 p-6 text-white sm:p-9">
          <div className="flex items-center gap-3">
            <div className="rounded-2xl bg-white/15 p-3">
              <ShieldCheck size={30} />
            </div>
            <div>
              <p className="text-sm font-semibold text-white/80">
                LOCAL BUDDY · TRUST &amp; SAFETY
              </p>
              <h1 className="text-2xl font-black sm:text-3xl">
                {t("title")}
              </h1>
            </div>
          </div>
          <p className="mt-4 max-w-2xl text-sm leading-6 text-white/90">
            {t("intro")}
          </p>
          <div className="mt-5 inline-flex items-center gap-2 rounded-full bg-white/15 px-4 py-2 text-sm font-bold">
            <LockKeyhole size={16} />
            {t("statusLabel")}: {statusText}
          </div>
        </section>

        <section className="mt-6 rounded-3xl border border-slate-200 bg-white p-6 shadow-sm sm:p-9">
          {loading ? (
            <div className="flex items-center justify-center gap-3 py-10 text-slate-600">
              <RefreshCw size={20} className="animate-spin" />
              {t("checkingStatus")}
            </div>
          ) : (
            <>
              <div className="flex items-start gap-4">
                <div className="rounded-2xl bg-blue-50 p-3 text-blue-700">
                  <StatusIcon size={28} />
                </div>
                <div className="min-w-0 flex-1">
                  <h2 className="text-xl font-black text-navy">
                    {isVerified
                      ? t("verifiedTitle")
                      : kycStatus === "Pending"
                        ? t("pendingTitle")
                        : kycStatus === "Rejected"
                          ? t("rejectedTitle")
                          : kycStatus === "Manual Review"
                            ? t("manualTitle")
                            : t("notStartedTitle")}
                  </h2>
                  <p className="mt-2 text-sm leading-6 text-slate-600">
                    {isVerified
                      ? t("verifiedDesc")
                      : kycStatus === "Pending"
                        ? t("pendingDesc")
                        : kycStatus === "Rejected"
                          ? verification?.failureReason === "VERIFICATION_RETRY_AVAILABLE"
                            ? t("retryAfterReviewDesc")
                            : t("rejectedDesc")
                          : kycStatus === "Manual Review"
                            ? t("manualDesc")
                            : t("notStartedDesc")}
                  </p>
                  {verification?.providerStatus && (
                    <p className="mt-2 text-xs text-slate-500">
                      {t("providerStatus")}: {verification.providerStatus}
                    </p>
                  )}
                </div>
                <span className={`shrink-0 rounded-full px-3 py-1 text-xs font-bold ${STATUS_STYLE[kycStatus] || STATUS_STYLE["Not Started"]}`}>
                  {statusText}
                </span>
              </div>

              {error && (
                <p className="mt-5 rounded-xl bg-rose-50 p-3 text-sm text-rose-700" role="alert">
                  {error}
                </p>
              )}
              {!isVerified && kycStatus !== "Manual Review" && (
                <div className="mt-6 rounded-2xl border border-slate-200 bg-slate-50 p-5">
                  <h3 className="font-extrabold text-navy">{t("whatToPrepareTitle")}</h3>
                  <ul className="mt-3 list-disc space-y-2 pl-5 text-sm leading-6 text-slate-700">
                    <li>{t("prepareId")}</li>
                    <li>{t("prepareCamera")}</li>
                    <li>{t("prepareLighting")}</li>
                  </ul>

                  <label className="mt-5 flex items-start gap-3 rounded-xl border border-slate-200 bg-white p-4 text-sm leading-6 text-slate-700">
                    <input
                      type="checkbox"
                      className="mt-1"
                      checked={consent}
                      onChange={(event) => setConsent(event.target.checked)}
                    />
                    <span>{t("consent")}</span>
                  </label>

                  <button
                    type="button"
                    className="btn-primary mt-5 inline-flex items-center gap-2"
                    disabled={!consent || starting}
                    onClick={startVerification}
                  >
                    <ExternalLink size={17} />
                    {starting ? t("starting") : kycStatus === "Pending" ? t("restartVerification") : t("startVerification")}
                  </button>
                </div>
              )}

              <div className="mt-6 flex flex-wrap items-center justify-between gap-3">
                <p className="max-w-2xl text-xs leading-5 text-slate-500">
                  {t("privacyNote")}
                </p>
                <button
                  type="button"
                  className="btn-light inline-flex items-center gap-2"
                  disabled={refreshing}
                  onClick={() => refreshStatus(true)}
                >
                  <RefreshCw size={16} className={refreshing ? "animate-spin" : ""} />
                  {t("refresh")}
                </button>
              </div>
            </>
          )}
        </section>

        <section className="mt-5 rounded-2xl border border-blue-100 bg-blue-50 p-5 text-sm leading-6 text-blue-900">
          <strong>{t("providerNoteTitle")}</strong> {t("providerNote")}
        </section>
      </div>
    </div>
  );
}
