import {
  Zap,
  TrendingUp,
  Flame,
  Compass,
  Rocket,
  ArrowRight,
  AlertTriangle,
  Check,
  X,
  GraduationCap,
  Calendar,
  Users,
  ClipboardList,
  MessageCircle,
  ShieldCheck,
} from "lucide-react";

// Universal application (one form for every position).
const APPLICATION_FORM_URL =
  "https://docs.google.com/forms/d/e/1FAIpQLSekDI8-7jydO8QjCVzhs8cAWnPLmoMnKjqVp6IzkI5NPV-P9A/viewform";

const GOLD = "#D4A64A";

const TEAM = [
  {
    name: "Company",
    role: null,
    handle: "KO Growth",
    url: null,
  },
  {
    name: "Kaua Oliveira",
    role: "CEO",
    handle: "@kauaoliveirallc",
    url: "https://www.instagram.com/kauaoliveirallc/",
  },
];

const VALUES = [
  {
    icon: Zap,
    title: "Speed",
    description:
      "We move fast and act with urgency. Every day is a chance to serve people and change their lives.",
  },
  {
    icon: TrendingUp,
    title: "Growth",
    description:
      "Push yourself to grow every single day. Go above and beyond in every area of your life.",
  },
  {
    icon: Flame,
    title: "Obsession",
    description:
      "Be obsessed with becoming a better version of yourself daily. We love competition.",
  },
  {
    icon: Compass,
    title: "Live in Congruence",
    description:
      "You're only as good as your standards. Do not accept anything other than the best.",
  },
  {
    icon: Rocket,
    title: "Above & Beyond",
    description:
      "Energy of excellence. Pressure makes diamonds. Put yourself in positions for exponential growth.",
  },
];

const STANDARDS = [
  "Go all-in every single day, full-time",
  "Respond fast. Speed is everything here",
  "Attend 5 team meetings per week",
  "Attend training sessions daily",
  "Take feedback and apply it the same day",
  "Work in EST timezone",
];

const NOT_FOR_YOU = [
  "You want to do the minimum and be done for the day",
  "You're not willing to work Sundays",
  "You're not willing to go all-in every day",
  "You're looking for a laid-back, low-effort gig",
  "You're not coachable and open to feedback",
];

const TRAINING = [
  {
    icon: Calendar,
    title: "Daily Training",
    description:
      "Every day starts with drills, coaching, and frameworks. You keep sharpening your skills, every day.",
  },
  {
    icon: GraduationCap,
    title: "Ramp Up Sheet",
    description:
      "A full step by step guide to get you ramped up on the offer in 24 hours.",
  },
  {
    icon: Users,
    title: "Group Training",
    description:
      "Live group sessions to review work, share wins, fix mistakes, and level everyone up.",
  },
  {
    icon: ClipboardList,
    title: "5x Weekly Team Meetings",
    description:
      "Regular check-ins with the team to stay aligned, share what's working, and hit targets together.",
  },
  {
    icon: TrendingUp,
    title: "Path to Move Up",
    description:
      "High performers get real opportunities to advance, including leadership positions.",
  },
  {
    icon: MessageCircle,
    title: "High-Performance Culture",
    description:
      "Professional, ambitious, and fun. We win as a team and celebrate every milestone together.",
  },
];

function KoGrowthLogo() {
  return (
    <div className="flex flex-col items-center" aria-label="KO Growth">
      <div className="flex items-stretch gap-3 sm:gap-4" style={{ color: GOLD }}>
        <span
          aria-hidden
          className="w-3 border-y-[7px] border-l-[7px] sm:w-4 sm:border-y-[9px] sm:border-l-[9px]"
          style={{ borderColor: GOLD }}
        />
        <span className="relative py-1 text-6xl leading-none font-black tracking-tight sm:text-8xl">
          ko
          <svg
            aria-hidden
            viewBox="0 0 24 24"
            className="absolute -top-1 -right-5 h-6 w-6 sm:-right-7 sm:h-8 sm:w-8"
            fill="none"
            stroke={GOLD}
            strokeWidth={3.5}
            strokeLinecap="square"
          >
            <path d="M5 19 19 5M9 5h10v10" />
          </svg>
        </span>
        <span
          aria-hidden
          className="ml-3 w-3 border-y-[7px] border-r-[7px] sm:ml-5 sm:w-4 sm:border-y-[9px] sm:border-r-[9px]"
          style={{ borderColor: GOLD }}
        />
      </div>
      <span
        className="mt-3 text-sm font-bold tracking-[0.6em] uppercase sm:text-base"
        style={{ color: GOLD, paddingLeft: "0.6em" }}
      >
        Growth
      </span>
    </div>
  );
}

export default function Home() {
  return (
    <div className="relative flex flex-1 flex-col overflow-x-hidden bg-[#0d0b08] text-white">
      {/* Ambient warm glow */}
      <div className="pointer-events-none absolute inset-0 overflow-hidden">
        <div className="absolute top-0 left-1/2 h-[40rem] w-[70rem] -translate-x-1/2 rounded-full bg-[#D4A64A]/10 blur-[140px]" />
        <div
          className="animate-drift absolute top-[60rem] -left-40 h-[28rem] w-[28rem] rounded-full bg-[#D4A64A]/10 blur-[120px]"
          style={{ animationDelay: "3s" }}
        />
        <div
          className="animate-drift absolute bottom-40 -right-40 h-[28rem] w-[28rem] rounded-full bg-[#D4A64A]/10 blur-[120px]"
          style={{ animationDelay: "6s" }}
        />
      </div>

      {/* Brand header */}
      <header className="relative z-10 mx-auto flex w-full max-w-4xl flex-col items-center px-6 pt-20 pb-10 sm:pt-28">
        <div className="animate-fade-in-up" style={{ animationDelay: "0.05s" }}>
          <KoGrowthLogo />
        </div>

        <div
          className="animate-fade-in-up mt-12 grid w-full max-w-md grid-cols-2 gap-8 text-center"
          style={{ animationDelay: "0.2s" }}
        >
          {TEAM.map((person) => (
            <div key={person.name} className="flex flex-col items-center">
              <p className="text-base font-bold text-white">{person.name}</p>
              {person.role && (
                <p className="mt-1 text-sm text-white">{person.role}</p>
              )}
              {person.url ? (
                <a
                  href={person.url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="mt-1 text-base font-medium hover:underline"
                  style={{ color: GOLD }}
                >
                  {person.handle}
                </a>
              ) : (
                <p className="mt-1 text-base font-medium" style={{ color: GOLD }}>
                  {person.handle}
                </p>
              )}
            </div>
          ))}
        </div>
      </header>

      {/* Hero */}
      <section className="relative z-10 mx-auto flex max-w-6xl flex-col items-center px-6 pt-12 pb-20 text-center sm:pb-28">
        <div
          className="animate-fade-in-up mb-6 inline-flex items-center gap-2 rounded-full border border-[#D4A64A]/40 bg-[#D4A64A]/10 px-4 py-1.5 text-sm font-semibold"
          style={{ animationDelay: "0.3s", color: GOLD }}
        >
          <span className="relative flex h-2 w-2">
            <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-[#D4A64A] opacity-75" />
            <span className="relative inline-flex h-2 w-2 rounded-full bg-[#D4A64A]" />
          </span>
          Now Hiring
        </div>

        <h1
          className="animate-fade-in-up text-6xl font-black tracking-tight text-white sm:text-8xl"
          style={{ animationDelay: "0.4s" }}
        >
          We&apos;re Hiring.
        </h1>

        <p
          className="animate-fade-in-up mt-6 max-w-2xl text-lg text-white sm:text-xl"
          style={{ animationDelay: "0.5s" }}
        >
          If you&apos;re obsessed with growth, allergic to average, and ready
          to earn what you&apos;re worth, we want to hear from you. A lot of
          room for growth with great leaders bringing you closer to your
          goals. Join the family.
        </p>

        <a
          href="#apply"
          className="animate-fade-in-up group mt-10 flex items-center gap-2 rounded-full bg-[#D4A64A] px-8 py-4 text-base font-bold text-black shadow-lg shadow-[#D4A64A]/25 transition-all hover:scale-105 hover:bg-[#e0b65c]"
          style={{ animationDelay: "0.6s" }}
        >
          Apply Now
          <ArrowRight className="h-5 w-5 transition-transform group-hover:translate-x-1" />
        </a>
      </section>

      {/* Standards */}
      <section className="relative z-10 mx-auto w-full max-w-6xl px-6 py-24">
        <div
          className="mb-3 inline-flex items-center gap-2 rounded-full bg-[#D4A64A]/10 px-4 py-1.5 text-xs font-bold tracking-wide uppercase"
          style={{ color: GOLD }}
        >
          <ShieldCheck className="h-3.5 w-3.5" />
          The Standard
        </div>
        <h2 className="text-4xl font-black tracking-tight sm:text-5xl">
          What We Expect From Everyone
        </h2>

        <div className="mt-10 grid grid-cols-1 gap-6 lg:grid-cols-2">
          <div className="rounded-2xl border border-white/10 bg-white/[0.03] p-8">
            <h3 className="text-xl font-bold">What You&apos;ll Commit To</h3>
            <ul className="mt-5 space-y-3">
              {STANDARDS.map((item) => (
                <li key={item} className="flex items-start gap-3 text-base text-white">
                  <span className="mt-0.5 flex h-5 w-5 flex-shrink-0 items-center justify-center rounded-full bg-[#D4A64A]/20" style={{ color: GOLD }}>
                    <Check className="h-3.5 w-3.5" />
                  </span>
                  {item}
                </li>
              ))}
            </ul>
          </div>

          <div className="rounded-2xl border border-white/10 bg-white/[0.03] p-8">
            <h3 className="text-xl font-bold">This is NOT for You If...</h3>
            <ul className="mt-5 space-y-3">
              {NOT_FOR_YOU.map((item) => (
                <li key={item} className="flex items-start gap-3 text-base text-white">
                  <span className="mt-0.5 flex h-5 w-5 flex-shrink-0 items-center justify-center rounded-full bg-red-600/20 text-red-400">
                    <X className="h-3.5 w-3.5" />
                  </span>
                  {item}
                </li>
              ))}
            </ul>
          </div>
        </div>
      </section>

      {/* Training & support */}
      <section className="relative z-10 mx-auto w-full max-w-6xl px-6 py-24">
        <div
          className="mb-3 inline-flex items-center gap-2 rounded-full bg-[#D4A64A]/10 px-4 py-1.5 text-xs font-bold tracking-wide uppercase"
          style={{ color: GOLD }}
        >
          <GraduationCap className="h-3.5 w-3.5" />
          Training &amp; Support
        </div>
        <h2 className="text-4xl font-black tracking-tight sm:text-5xl">
          You Won&apos;t Be Left to Figure It Out Alone
        </h2>
        <p className="mt-4 max-w-2xl text-lg text-white">
          We invest in your success from day one. You&apos;ll get structured
          training and live coaching every single week.
        </p>

        <div className="mt-10 grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-3">
          {TRAINING.map(({ icon: Icon, title, description }) => (
            <div
              key={title}
              className="rounded-2xl border border-white/10 bg-white/[0.03] p-6"
            >
              <div
                className="mb-4 inline-flex h-11 w-11 items-center justify-center rounded-xl bg-[#D4A64A]/15"
                style={{ color: GOLD }}
              >
                <Icon className="h-5.5 w-5.5" />
              </div>
              <h3 className="text-lg font-bold">{title}</h3>
              <p className="mt-2 text-base leading-relaxed text-white">
                {description}
              </p>
            </div>
          ))}
        </div>
      </section>

      {/* Universal application */}
      <section id="apply" className="relative z-10 mx-auto w-full max-w-4xl px-6 py-24">
        <div className="mb-10 text-center">
          <p
            className="text-sm font-semibold tracking-[0.3em] uppercase"
            style={{ color: GOLD }}
          >
            Apply
          </p>
          <h2 className="mt-3 text-4xl font-black tracking-tight sm:text-5xl">
            Join the Team
          </h2>
          <p className="mx-auto mt-4 max-w-xl text-lg text-white">
            One application for every position. Fill it out below. We review
            every submission, and only the obsessed move forward.
          </p>
        </div>

        <div className="overflow-hidden rounded-2xl border border-[#D4A64A]/30 bg-white shadow-2xl shadow-[#D4A64A]/10">
          <iframe
            src={`${APPLICATION_FORM_URL}?embedded=true`}
            width="100%"
            height="1100"
            className="block"
            title="KO Growth application"
          >
            Loading application form…
          </iframe>
        </div>

        <p className="mt-4 text-center text-base text-white">
          Form not loading?{" "}
          <a
            href={APPLICATION_FORM_URL}
            target="_blank"
            rel="noopener noreferrer"
            className="font-semibold underline underline-offset-2"
            style={{ color: GOLD }}
          >
            Open it in a new tab
          </a>
          .
        </p>
        <p className="mt-2 text-center text-base text-white">
          Got questions?{" "}
          <a
            href="https://www.instagram.com/kauaoliveirallc/"
            target="_blank"
            rel="noopener noreferrer"
            className="font-semibold underline underline-offset-2"
            style={{ color: GOLD }}
          >
            @kauaoliveirallc
          </a>
        </p>
      </section>

      {/* Core values */}
      <section className="relative z-10 mx-auto w-full max-w-6xl px-6 py-24">
        <div className="mb-16 text-center">
          <p
            className="text-sm font-semibold tracking-[0.3em] uppercase"
            style={{ color: GOLD }}
          >
            What We Stand For
          </p>
          <h2 className="mt-3 text-4xl font-black tracking-tight sm:text-5xl">
            Our Core Values
          </h2>
        </div>

        <div className="grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-5">
          {VALUES.map(({ icon: Icon, title, description }) => (
            <div
              key={title}
              className="group relative overflow-hidden rounded-2xl border border-white/10 bg-white/[0.03] p-6 transition-all hover:-translate-y-1 hover:border-[#D4A64A]/50 hover:bg-white/[0.06]"
            >
              <div className="mb-4 inline-flex h-11 w-11 items-center justify-center rounded-xl bg-[#D4A64A]/15 text-[#D4A64A] transition-colors group-hover:bg-[#D4A64A] group-hover:text-black">
                <Icon className="h-5.5 w-5.5" />
              </div>
              <h3 className="text-lg font-bold">{title}</h3>
              <p className="mt-2 text-base leading-relaxed text-white">
                {description}
              </p>
            </div>
          ))}
        </div>
      </section>

      {/* Mission statement banner */}
      <section className="relative z-10 border-y border-white/10 bg-white/[0.03] py-14">
        <div className="mx-auto max-w-4xl overflow-hidden px-6 text-center">
          <p
            className="text-xs font-semibold tracking-[0.3em] uppercase"
            style={{ color: GOLD }}
          >
            Our Mission
          </p>
          <p className="mt-4 text-2xl leading-snug font-bold sm:text-3xl">
            Become industry leaders. Grow 8 Figure Info Offers.
          </p>
        </div>
      </section>

      {/* Interested in working with us */}
      <section className="relative z-10 py-24">
        <div className="mx-auto max-w-3xl px-6 text-center">
          <h2 className="text-4xl font-black tracking-tight sm:text-5xl">
            If You&apos;re Interested in{" "}
            <span style={{ color: GOLD }}>Working With Us</span>
          </h2>
          <p className="mt-6 text-lg text-white">
            We review every single application. If you make it past the first
            round, you will be invited to an interview where you will answer
            questions and also role play.
          </p>
          <a
            href="#apply"
            className="group mx-auto mt-10 inline-flex items-center gap-2 rounded-full bg-[#D4A64A] px-8 py-4 text-base font-bold text-black transition-all hover:scale-105 hover:bg-[#e0b65c]"
          >
            Apply Now
            <ArrowRight className="h-5 w-5 transition-transform group-hover:translate-x-1" />
          </a>
        </div>
      </section>

      {/* Footer */}
      <footer className="relative z-10 border-t border-white/10 py-10">
        <div className="mx-auto flex max-w-6xl flex-col items-center justify-between gap-4 px-6 text-sm text-white sm:flex-row">
          <span>
            © {new Date().getFullYear()} KO Growth. All rights reserved.
          </span>
          <span>Speed. Growth. Obsession. Excellence.</span>
        </div>
      </footer>

      {/* Disclaimer */}
      <div className="relative z-10 border-t-2 border-[#D4A64A] bg-amber-50 px-6 py-6">
        <p className="mx-auto flex max-w-4xl items-center justify-center gap-2 text-center text-sm text-black">
          <AlertTriangle className="h-4 w-4 flex-shrink-0 text-black" />
          Individual results vary. Any earnings depend on performance and are
          not guaranteed. Results depend on effort, coachability, and market
          conditions.
        </p>
      </div>
    </div>
  );
}
