import { useEffect, useRef, useState } from "react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import { GoogleLogin } from "@react-oauth/google";
import {
  Compass,
  ShieldCheck,
  CheckCircle2,
  Eye,
  EyeOff,
  UserRound,
  MapPin,
  MailCheck,
  RefreshCw,
  Timer,
  KeyRound,
  ArrowLeft,
} from "lucide-react";
import { useTranslation } from "react-i18next";
import api from "../services/api";

function ForgotPasswordForm() {
  const { t } = useTranslation("auth");
  const [email, setEmail] = useState("");
  const [otpSent, setOtpSent] = useState(false);
  const [otp, setOtp] = useState("");
  const [password, setPassword] = useState("");
  const [confirmation, setConfirmation] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const [complete, setComplete] = useState(false);
  const [resendSeconds, setResendSeconds] = useState(0);

  useEffect(() => {
    if (resendSeconds <= 0) return undefined;
    const timer = window.setTimeout(
      () => setResendSeconds((seconds) => Math.max(0, seconds - 1)),
      1000,
    );
    return () => window.clearTimeout(timer);
  }, [resendSeconds]);

  async function requestCode(event) {
    event?.preventDefault();
    setError("");
    setLoading(true);
    try {
      const { data } = await api.post("/auth/forgot-password", { email });
      setOtpSent(true);
      setOtp("");
      setResendSeconds(60);
      setMessage(data.message || t("forgotSuccess"));
    } catch (requestError) {
      setError(requestError.response?.data?.message || t("connectError"));
    } finally {
      setLoading(false);
    }
  }

  async function submitReset(event) {
    event.preventDefault();
    setError("");
    if (password !== confirmation) {
      setError(t("passwordMismatch"));
      return;
    }
    setLoading(true);
    try {
      await api.post("/auth/reset-password", { email, otp, password });
      setComplete(true);
    } catch (requestError) {
      setError(requestError.response?.data?.message || t("connectError"));
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="container-page py-8 sm:py-12">
      <section className="panel mx-auto w-full max-w-lg p-5 sm:p-8">
        <Link
          to="/login"
          className="inline-flex items-center gap-2 text-xs font-bold text-slate-500 transition hover:text-brand"
        >
          <ArrowLeft size={15} />
          {t("forgotBackToLogin")}
        </Link>
        <div className="mt-7 text-center">
          <span className="mx-auto grid h-14 w-14 place-items-center rounded-2xl bg-sky-50 text-brand ring-1 ring-sky-100">
            <KeyRound size={25} />
          </span>
          <h1 className="mt-4 text-2xl font-black text-navy">
            {complete ? t("resetSuccessTitle") : t("forgotTitle")}
          </h1>
          <p className="mx-auto mt-2 max-w-sm text-sm leading-6 text-slate-500">
            {complete
              ? t("resetSuccess")
              : otpSent
                ? t("resetOtpHint")
                : t("forgotSubtitle")}
          </p>
        </div>
        {complete ? (
          <Link to="/login" className="btn-primary mt-7 w-full">
            {t("login")}
          </Link>
        ) : (
          <form
            className="mt-7 space-y-4"
            onSubmit={otpSent ? submitReset : requestCode}
          >
            <label className="block text-xs font-bold">
              Email
              <input
                className="field mt-2"
                type="email"
                autoComplete="email"
                value={email}
                onChange={(event) => setEmail(event.target.value)}
                placeholder="example@gmail.com"
                readOnly={otpSent}
                required
              />
            </label>
            {otpSent && (
              <>
                <label className="block text-xs font-bold">
                  {t("resetOtpLabel")}
                  <input
                    className="field mt-2 text-center text-lg font-bold tracking-[0.4em]"
                    type="text"
                    inputMode="numeric"
                    autoComplete="one-time-code"
                    pattern="[0-9]{6}"
                    maxLength={6}
                    value={otp}
                    onChange={(event) =>
                      setOtp(event.target.value.replace(/\D/g, "").slice(0, 6))
                    }
                    required
                  />
                </label>
                <label className="block text-xs font-bold">
                  {t("newPassword")}
                  <input
                    className="field mt-2"
                    type="password"
                    autoComplete="new-password"
                    minLength={8}
                    value={password}
                    onChange={(event) => setPassword(event.target.value)}
                    required
                  />
                </label>
                <label className="block text-xs font-bold">
                  {t("confirmPassword")}
                  <input
                    className="field mt-2"
                    type="password"
                    autoComplete="new-password"
                    minLength={8}
                    value={confirmation}
                    onChange={(event) => setConfirmation(event.target.value)}
                    required
                  />
                </label>
                <div className="flex items-center justify-between gap-3 text-xs">
                  <button
                    type="button"
                    onClick={() => {
                      setOtpSent(false);
                      setOtp("");
                      setPassword("");
                      setConfirmation("");
                      setMessage("");
                      setError("");
                      setResendSeconds(0);
                    }}
                    className="font-bold text-slate-500 transition hover:text-brand"
                  >
                    {t("resetChangeEmail")}
                  </button>
                  <button
                    type="button"
                    onClick={() => requestCode()}
                    disabled={loading || resendSeconds > 0}
                    className="font-bold text-brand transition hover:text-emerald-700 disabled:cursor-not-allowed disabled:opacity-50"
                  >
                    {resendSeconds > 0
                      ? t("resetResendIn", { seconds: resendSeconds })
                      : t("resetResend")}
                  </button>
                </div>
              </>
            )}
            {message && (
              <p
                role="status"
                className="rounded-xl border border-emerald-100 bg-emerald-50 p-3 text-xs leading-5 text-emerald-800"
              >
                {message}
              </p>
            )}
            {error && (
              <p
                role="alert"
                className="rounded-xl border border-rose-100 bg-rose-50 p-3 text-xs leading-5 text-rose-700"
              >
                {error}
              </p>
            )}
            <button
              type="submit"
              disabled={loading}
              className="btn-primary w-full disabled:opacity-60"
            >
              {loading
                ? t("processing")
                : otpSent
                  ? t("resetSubmit")
                  : t("forgotSubmit")}
            </button>
          </form>
        )}
      </section>
    </div>
  );
}

export default function AuthPage({ mode = "login" }) {
  const { t } = useTranslation("auth");
  const register = mode === "register";
  const previousMode = useRef(register);
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const [expiredSession] = useState(searchParams.get("reason") === "session-expired");
  const [form, setForm] = useState({
    fullName: "",
    email: "",
    password: "",
    phone: "",
    role: "traveler",
  });
  const [show, setShow] = useState(false);
  const [error, setError] = useState(
    expiredSession ? "Phiên đăng nhập đã hết hạn. Vui lòng đăng nhập lại." : "",
  );
  const [success, setSuccess] = useState(false);
  const [loading, setLoading] = useState(false);
  const [otpSent, setOtpSent] = useState(false);
  const [otp, setOtp] = useState("");
  const [otpExpiresAt, setOtpExpiresAt] = useState(0);
  const [resendAvailableAt, setResendAvailableAt] = useState(0);
  const [now, setNow] = useState(Date.now());
  const googleClientId = import.meta.env.VITE_GOOGLE_CLIENT_ID?.trim();

  useEffect(() => {
    if (!otpSent) return undefined;
    const timer = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, [otpSent]);

  useEffect(() => {
    if (previousMode.current === register) return;
    previousMode.current = register;
    setError("");
    setSuccess(false);
    setOtpSent(false);
    setOtp("");
  }, [register]);

  const otpSecondsLeft = Math.max(0, Math.ceil((otpExpiresAt - now) / 1000));
  const resendSecondsLeft = Math.max(0, Math.ceil((resendAvailableAt - now) / 1000));

  function completeLogin(data) {
    localStorage.setItem("lb_token", data.token);
    localStorage.setItem("lb_user", JSON.stringify(data.user));
    navigate("/", { replace: true });
    window.dispatchEvent(new Event("lb-auth-change"));
  }

  async function sendRegistrationOtp() {
    setError("");
    setSuccess(false);
    setLoading(true);
    try {
      const { data } = await api.post("/auth/register", form);
      setOtpSent(true);
      setOtp("");
      const sentAt = Date.now();
      setNow(sentAt);
      setOtpExpiresAt(sentAt + (data.expiresInSeconds || 120) * 1000);
      setResendAvailableAt(sentAt + (data.resendAvailableInSeconds || 30) * 1000);
      setSuccess(true);
      setError(data.message || t("otpSent"));
    } catch (e) {
      setError(e.response?.data?.message || t("connectError"));
    } finally {
      setLoading(false);
    }
  }

  async function googleLogin(credential) {
    setError("");
    setSuccess(false);
    if (!credential) {
      setError(t("googleMissingToken"));
      return;
    }
    setLoading(true);
    try {
      const { data } = await api.post("/auth/google", { idToken: credential });
      completeLogin(data);
    } catch (e) {
      setError(e.response?.data?.message || t("connectError"));
    } finally {
      setLoading(false);
    }
  }

  function change(e) {
    setForm({ ...form, [e.target.name]: e.target.value });
  }
  async function submit(e) {
    e.preventDefault();
    setError("");
    setSuccess(false);
    if (register && !otpSent) {
      await sendRegistrationOtp();
      return;
    }
    setLoading(true);
    try {
      const { data } = register
        ? await api.post("/auth/register/verify-otp", {
            email: form.email,
            otp,
          })
        : await api.post("/auth/login", {
            email: form.email,
            password: form.password,
          });
      if (register) {
        setSuccess(true);
        setError(data.message || t("registerSuccess"));
        window.setTimeout(() => navigate("/login", { replace: true }), 1200);
      } else {
        completeLogin(data);
      }
    } catch (e) {
      setError(
        e.response?.data?.message ||
          t("connectError"),
      );
    } finally {
      setLoading(false);
    }
  }
  if (mode === "forgot-password") return <ForgotPasswordForm />;

  return (
    <div className="container-page py-8 sm:py-12">
      <div className="grid items-stretch gap-6 lg:grid-cols-[.8fr_1.2fr]">
        <section className="relative hidden overflow-hidden rounded-2xl bg-[#075f88] p-8 text-white lg:block">
          <img
            className="absolute inset-0 h-full w-full object-cover opacity-35"
            src="https://images.unsplash.com/photo-1530789253388-582c481c54b0?auto=format&fit=crop&w=1000&q=85"
            alt={t("heroAlt")}
          />
          <div className="relative flex h-full flex-col">
            <div className="flex items-center gap-2">
              <span className="grid h-10 w-10 place-items-center rounded-xl bg-white/20">
                <Compass />
              </span>
              <b>LOCAL BUDDY</b>
            </div>
            <span className="mt-16 w-fit rounded-full bg-emerald-300/20 px-3 py-1 text-[10px] font-extrabold text-emerald-100">
              {t("communityBadge")}
            </span>
            <h1 className="mt-4 text-4xl font-black leading-tight">
              {t("heroTitleLine1")}
              <br />
              {t("heroTitleLine2")}
            </h1>
            <p className="mt-4 max-w-sm text-sm leading-6 text-blue-100">
              {t("heroDesc")}
            </p>
            <div className="mt-auto grid grid-cols-3 gap-3 pt-12">
              {[
                ["12.5K+", "statUsers"],
                ["98.5%", "statSatisfied"],
                ["24/7", "statSupport"],
              ].map((x) => (
                <div
                  className="rounded-xl bg-white/15 p-3 backdrop-blur"
                  key={x[0]}
                >
                  <b className="text-xl">{x[0]}</b>
                  <p className="mt-1 text-[10px] text-blue-100">{t(x[1])}</p>
                </div>
              ))}
            </div>
          </div>
        </section>
        <section className="panel mx-auto w-full max-w-2xl p-5 sm:p-8">
          <div className="text-center">
            <span className="eyebrow">{t("startJourney")}</span>
            <h2 className="mt-2 text-2xl font-black text-navy">
              {register
                ? t("registerTitle")
                : t("loginTitle")}
            </h2>
            <p className="mt-2 text-xs text-slate-500">
              {register
                ? t("registerSubtitle")
                : t("loginSubtitle")}
            </p>
          </div>
          <div className="mt-6 grid grid-cols-2 rounded-xl bg-slate-100 p-1">
            <Link
              className={`rounded-lg py-2.5 text-center text-xs font-bold ${!register ? "bg-white text-brand shadow-sm" : "text-slate-500"}`}
              to="/login"
            >
              {t("tabLogin")}
            </Link>
            <Link
              className={`rounded-lg py-2.5 text-center text-xs font-bold ${register ? "bg-white text-brand shadow-sm" : "text-slate-500"}`}
              to="/register"
            >
              {t("tabRegister")}
            </Link>
          </div>
          <div className="mt-5 rounded-xl bg-blue-50 p-3 text-xs text-slate-600">
            <ShieldCheck size={16} className="mr-2 inline text-brand" />
            {t("adminNotice")}
          </div>
          <form className="mt-5 space-y-4" onSubmit={submit}>
            {register && !otpSent && (
              <>
                <label className="block text-xs font-bold">
                  {t("fullName")}
                  <input
                    className="field mt-2"
                    name="fullName"
                    value={form.fullName}
                    onChange={change}
                    placeholder={t("fullNamePlaceholder")}
                    required
                  />
                </label>
                <label className="block text-xs font-bold">
                  {t("rolePrompt")}
                </label>
                <div className="grid gap-3 sm:grid-cols-2">
                  <button
                    type="button"
                    onClick={() => setForm({ ...form, role: "traveler" })}
                    className={`rounded-xl border p-4 text-left ${form.role === "traveler" ? "border-brand bg-blue-50 ring-1 ring-brand" : "border-slate-200 bg-white"}`}
                  >
                    <UserRound className="text-brand" size={20} />
                    <b className="mt-2 block text-sm">Traveler</b>
                    <span className="mt-1 block text-[11px] leading-5 text-slate-500">
                      {t("travelerDesc")}
                    </span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setForm({ ...form, role: "local" })}
                    className={`rounded-xl border p-4 text-left ${form.role === "local" ? "border-brand bg-blue-50 ring-1 ring-brand" : "border-slate-200 bg-white"}`}
                  >
                    <MapPin className="text-emerald-600" size={20} />
                    <b className="mt-2 block text-sm">Local</b>
                    <span className="mt-1 block text-[11px] leading-5 text-slate-500">
                      {t("localDesc")}
                    </span>
                  </button>
                </div>
              </>
            )}
            {(!register || !otpSent) && (
              <label className="block text-xs font-bold">
                Email
                <input
                  className="field mt-2"
                  type="email"
                  name="email"
                  value={form.email}
                  onChange={change}
                  placeholder="example@gmail.com"
                  required
                />
              </label>
            )}
            {register && !otpSent && (
              <label className="block text-xs font-bold">
                {t("phone")}
                <input
                  className="field mt-2"
                  name="phone"
                  value={form.phone}
                  onChange={change}
                  placeholder="09xxxxxxxx"
                  pattern="0[0-9]{9}"
                  title={t("phoneTitle")}
                  required
                />
              </label>
            )}
            {(!register || !otpSent) && (
              <label className="block text-xs font-bold">
                {t("password")}
                <span className="relative mt-2 block">
                  <input
                    className="field pr-10"
                    type={show ? "text" : "password"}
                    name="password"
                    value={form.password}
                    onChange={change}
                    placeholder={register ? t("passwordPlaceholderRegister") : t("passwordPlaceholderLogin")}
                    minLength={8}
                    required
                  />
                  <button
                    type="button"
                    onClick={() => setShow(!show)}
                    className="absolute right-3 top-3 text-slate-400"
                  >
                    {show ? <EyeOff size={17} /> : <Eye size={17} />}
                  </button>
                </span>
              </label>
            )}
            {!register && (
              <div className="-mt-2 flex justify-end">
                <Link
                  to="/forgot-password"
                  className="text-xs font-bold text-brand transition hover:text-emerald-700"
                >
                  {t("forgotPasswordLink")}
                </Link>
              </div>
            )}
            {register && !otpSent && (
              <p className="text-[11px] text-slate-500">
                <CheckCircle2
                  size={13}
                  className="mr-1 inline text-emerald-600"
                />
                {t("passwordMin")}
              </p>
            )}
            {register && otpSent && (
              <div className="rounded-2xl border border-sky-100 bg-gradient-to-br from-sky-50 via-white to-emerald-50 p-4 sm:p-6">
                <div className="flex items-center gap-3">
                  <span className="grid h-12 w-12 shrink-0 place-items-center rounded-2xl bg-white text-brand shadow-sm ring-1 ring-sky-100">
                    <MailCheck size={23} />
                  </span>
                  <div>
                    <p className="text-[10px] font-black uppercase tracking-[0.16em] text-emerald-700">
                      Email OTP
                    </p>
                    <h3 className="mt-0.5 text-base font-black text-navy sm:text-lg">
                      {t("otpCheckEmail")}
                    </h3>
                  </div>
                </div>
                <p className="mt-4 text-xs leading-5 text-slate-600">
                  {t("otpSentTo", { email: form.email })}
                </p>
                <label
                  className="mt-5 block text-xs font-bold text-slate-700"
                  htmlFor="registration-otp"
                >
                  {t("otpLabel")}
                  <input
                    id="registration-otp"
                    className="field mt-2 h-14 rounded-xl border-sky-200 bg-white text-center text-2xl font-black tracking-[0.5em] shadow-sm placeholder:tracking-[0.35em] focus:border-brand"
                    inputMode="numeric"
                    autoComplete="one-time-code"
                    autoFocus
                    maxLength={6}
                    pattern="[0-9]{6}"
                    value={otp}
                    onChange={(event) => setOtp(event.target.value.replace(/\D/g, "").slice(0, 6))}
                    placeholder="••••••"
                    required
                  />
                </label>
                <div className="mt-4 flex items-center justify-between gap-3">
                  <span className={`inline-flex items-center gap-1.5 text-xs font-semibold ${otpSecondsLeft > 0 ? "text-slate-600" : "text-rose-600"}`}>
                    <Timer size={15} className={otpSecondsLeft > 0 ? "text-brand" : "text-rose-500"} />
                    {otpSecondsLeft ? t("otpTimerLabel") : t("otpExpired")}
                  </span>
                  {otpSecondsLeft > 0 && (
                    <span
                      aria-label={t("otpExpiresIn", {
                        time: `${Math.floor(otpSecondsLeft / 60)}:${String(otpSecondsLeft % 60).padStart(2, "0")}`,
                      })}
                      className="shrink-0 rounded-full bg-white px-2.5 py-1 text-[11px] font-black tabular-nums text-brand ring-1 ring-sky-100"
                    >
                      {Math.floor(otpSecondsLeft / 60)}:{String(otpSecondsLeft % 60).padStart(2, "0")}
                    </span>
                  )}
                </div>
                <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-slate-200/80">
                  <div
                    className={`h-full rounded-full transition-[width] duration-700 ${otpSecondsLeft <= 30 ? "bg-rose-500" : "bg-gradient-to-r from-brand to-emerald-500"}`}
                    style={{ width: `${Math.min(100, (otpSecondsLeft / 120) * 100)}%` }}
                  />
                </div>
                <div className="mt-4 flex flex-wrap items-center justify-between gap-2 border-t border-sky-100 pt-3">
                  <span className="text-[11px] text-slate-500">
                    {t("otpPrivacyHint")}
                  </span>
                  <button
                    type="button"
                    className="inline-flex items-center gap-1.5 rounded-lg px-2 py-1 text-xs font-bold text-brand transition hover:bg-white disabled:cursor-not-allowed disabled:text-slate-400"
                    disabled={loading || resendSecondsLeft > 0}
                    onClick={sendRegistrationOtp}
                  >
                    <RefreshCw size={13} className={loading ? "animate-spin" : ""} />
                    {loading
                      ? t("processing")
                      : resendSecondsLeft
                        ? t("otpResendIn", { seconds: resendSecondsLeft })
                        : t("otpResend")}
                  </button>
                </div>
              </div>
            )}
            {error && (
              <p
                role="alert"
                className={`rounded-lg p-3 text-xs leading-5 ${success ? "bg-emerald-50 text-emerald-700" : "bg-rose-50 text-rose-700"}`}
              >
                {error}
              </p>
            )}
            <button
              disabled={loading || (register && otpSent && otpSecondsLeft === 0)}
              className="btn-primary w-full disabled:opacity-60"
            >
              {loading
                ? t("processing")
                : register
                  ? otpSent
                    ? t("otpVerify")
                    : t("signUp")
                  : t("login")}{" "}
              →
            </button>
          </form>
          {!register && (
            <div className="mt-5 flex flex-col items-center gap-3">
              <span className="text-[11px] text-slate-400">{t("googleContinueWith")}</span>
              {googleClientId ? (
                <div className={loading ? "pointer-events-none opacity-60" : ""}>
                  <GoogleLogin
                    onSuccess={(response) => googleLogin(response.credential)}
                    onError={() => setError(t("googleInitError"))}
                    useOneTap={false}
                  />
                </div>
              ) : (
                <p role="alert" className="text-center text-xs text-amber-700">
                  {t("googleNotConfigured")}
                </p>
              )}
            </div>
          )}
          <p className="mt-5 text-center text-[11px] leading-5 text-slate-500">
            {t("terms")}
          </p>
        </section>
      </div>
    </div>
  );
}
