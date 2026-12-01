import Navbar from "../components/Navbar";
import Footer from "../components/Footer";
import FloatingChatWidget from "../components/FloatingChatWidget";
import AccountRequirementsGate from "../components/AccountRequirementsGate";

export default function MainLayout({ children }) {
  return (
    <AccountRequirementsGate
      restrictedContent={({ notices, title }) => (
        <>
          <Navbar />
          <div className="h-[73px]" aria-hidden="true" />
          <aside className="border-b border-amber-200 bg-amber-50 px-4 py-4" aria-label={title}>
            <div className="container-page">
              <p className="mb-3 text-sm font-extrabold text-amber-950">
                {title}
              </p>
              <div className="grid gap-2 sm:grid-cols-2">{notices}</div>
            </div>
          </aside>
          <main className="min-h-[60vh]">{children}</main>
          <Footer />
          <FloatingChatWidget />
        </>
      )}
    >
      <>
        <Navbar />
        <div className="h-[73px]" aria-hidden="true" />
        <main className="min-h-[60vh]">{children}</main>
        <Footer />
        <FloatingChatWidget />
      </>
    </AccountRequirementsGate>
  );
}
