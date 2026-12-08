interface GameIconProps {
  slug: string;
  className?: string;
}

/**
 * Bespoke crisp vector SVG emblems for all 21 Neon Vault games.
 */
export function GameIcon({ slug, className = "h-12 w-12" }: GameIconProps) {
  switch (slug) {
    case "crash":
      return (
        <svg viewBox="0 0 64 64" fill="none" aria-hidden="true" className={className}>
          <path
            d="M12 50L28 34L36 40L52 14"
            stroke="#fb923c"
            strokeWidth="3.5"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
          <path
            d="M44 12L54 12L52 22"
            stroke="#fde047"
            strokeWidth="3.5"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
          <path
            d="M46 18C41 20 35 25 32 30L34 32C39 29 44 23 46 18Z"
            fill="#f97316"
            stroke="#fed7aa"
            strokeWidth="1.5"
          />
          <circle cx="49" cy="15" r="3" fill="#fef08a" />
          <path d="M12 52H52" stroke="#334155" strokeWidth="2" strokeLinecap="round" />
        </svg>
      );

    case "slots":
      return (
        <svg viewBox="0 0 64 64" fill="none" aria-hidden="true" className={className}>
          <rect
            x="8"
            y="14"
            width="42"
            height="36"
            rx="8"
            fill="#1e1b2e"
            stroke="#fbbf24"
            strokeWidth="2.8"
          />
          <rect
            x="13"
            y="20"
            width="9"
            height="24"
            rx="2.5"
            fill="#0f172a"
            stroke="#f59e0b"
            strokeWidth="1.2"
          />
          <rect
            x="24.5"
            y="20"
            width="9"
            height="24"
            rx="2.5"
            fill="#0f172a"
            stroke="#f59e0b"
            strokeWidth="1.2"
          />
          <rect
            x="36"
            y="20"
            width="9"
            height="24"
            rx="2.5"
            fill="#0f172a"
            stroke="#f59e0b"
            strokeWidth="1.2"
          />
          <text x="17.5" y="36" textAnchor="middle" fill="#fde047" fontSize="12" fontWeight="900">
            7
          </text>
          <text x="29" y="36" textAnchor="middle" fill="#fde047" fontSize="12" fontWeight="900">
            7
          </text>
          <text x="40.5" y="36" textAnchor="middle" fill="#fde047" fontSize="12" fontWeight="900">
            7
          </text>
          <path
            d="M50 32H55V20"
            stroke="#fbbf24"
            strokeWidth="2.8"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
          <circle cx="55" cy="17" r="4" fill="#ef4444" stroke="#fecaca" strokeWidth="1.4" />
        </svg>
      );

    case "gem-cascade":
      return (
        <svg viewBox="0 0 64 64" fill="none" aria-hidden="true" className={className}>
          <polygon
            points="32,8 48,22 32,38 16,22"
            fill="#c084fc"
            stroke="#f3e8ff"
            strokeWidth="2"
          />
          <polygon points="32,8 48,22 32,22" fill="#e9d5ff" fillOpacity="0.55" />
          <polygon
            points="18,36 28,46 18,56 8,46"
            fill="#38bdf8"
            stroke="#e0f2fe"
            strokeWidth="1.8"
          />
          <polygon
            points="46,36 56,46 46,56 36,46"
            fill="#34d399"
            stroke="#d1fae5"
            strokeWidth="1.8"
          />
          <circle cx="32" cy="49" r="5" fill="#f59e0b" stroke="#fef08a" strokeWidth="1.6" />
        </svg>
      );

    case "triple-777":
      return (
        <svg viewBox="0 0 64 64" fill="none" aria-hidden="true" className={className}>
          <rect
            x="6"
            y="12"
            width="52"
            height="40"
            rx="10"
            fill="#2a0f0a"
            stroke="#f59e0b"
            strokeWidth="2.8"
          />
          <path
            d="M12 22H23L16 44"
            stroke="#fde047"
            strokeWidth="4"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
          <path
            d="M27 20H39L31 45"
            stroke="#fb7185"
            strokeWidth="4.4"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
          <path
            d="M42 22H53L46 44"
            stroke="#fde047"
            strokeWidth="4"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </svg>
      );

    case "blackjack":
      return (
        <svg viewBox="0 0 64 64" fill="none" aria-hidden="true" className={className}>
          <rect
            x="10"
            y="14"
            width="28"
            height="38"
            rx="5"
            transform="rotate(-8 10 14)"
            fill="#f8fafc"
            stroke="#cbd5e1"
            strokeWidth="1.8"
          />
          <rect
            x="26"
            y="12"
            width="28"
            height="38"
            rx="5"
            transform="rotate(7 26 12)"
            fill="#ffffff"
            stroke="#10b981"
            strokeWidth="2.2"
          />
          <text x="21" y="34" fill="#0f172a" fontSize="14" fontWeight="900">
            A
          </text>
          <text x="38" y="36" fill="#dc2626" fontSize="14" fontWeight="900">
            K
          </text>
          <circle cx="38" cy="44" r="3.5" fill="#10b981" />
        </svg>
      );

    case "roulette":
      return (
        <svg viewBox="0 0 64 64" fill="none" aria-hidden="true" className={className}>
          <circle cx="32" cy="32" r="24" fill="#1e1b2e" stroke="#f59e0b" strokeWidth="3" />
          <circle
            cx="32"
            cy="32"
            r="18"
            fill="#0f172a"
            stroke="#e11d48"
            strokeWidth="5"
            strokeDasharray="7 7"
          />
          <circle cx="32" cy="32" r="11" fill="#064e3b" stroke="#fbbf24" strokeWidth="2" />
          <line x1="32" y1="21" x2="32" y2="43" stroke="#fde047" strokeWidth="2" />
          <line x1="21" y1="32" x2="43" y2="32" stroke="#fde047" strokeWidth="2" />
          <circle cx="32" cy="32" r="3.5" fill="#fef08a" />
          <circle cx="44" cy="20" r="2.8" fill="#ffffff" />
        </svg>
      );

    case "plinko":
      return (
        <svg viewBox="0 0 64 64" fill="none" aria-hidden="true" className={className}>
          <circle cx="32" cy="11" r="4.5" fill="#f472b6" stroke="#fbcfe8" strokeWidth="1.5" />
          <circle cx="32" cy="22" r="2.5" fill="#c4b5fd" />
          <circle cx="24" cy="32" r="2.5" fill="#c4b5fd" />
          <circle cx="40" cy="32" r="2.5" fill="#c4b5fd" />
          <circle cx="17" cy="42" r="2.5" fill="#c4b5fd" />
          <circle cx="32" cy="42" r="2.5" fill="#c4b5fd" />
          <circle cx="47" cy="42" r="2.5" fill="#c4b5fd" />
          <rect x="10" y="50" width="12" height="7" rx="2.5" fill="#ef4444" />
          <rect x="26" y="50" width="12" height="7" rx="2.5" fill="#f59e0b" />
          <rect x="42" y="50" width="12" height="7" rx="2.5" fill="#ef4444" />
        </svg>
      );

    case "mines":
      return (
        <svg viewBox="0 0 64 64" fill="none" aria-hidden="true" className={className}>
          <rect
            x="8"
            y="8"
            width="21"
            height="21"
            rx="5"
            fill="#0c2d48"
            stroke="#38bdf8"
            strokeWidth="1.8"
          />
          <rect
            x="35"
            y="8"
            width="21"
            height="21"
            rx="5"
            fill="#064e3b"
            stroke="#34d399"
            strokeWidth="2"
          />
          <rect
            x="8"
            y="35"
            width="21"
            height="21"
            rx="5"
            fill="#450a1a"
            stroke="#f43f5e"
            strokeWidth="2"
          />
          <rect
            x="35"
            y="35"
            width="21"
            height="21"
            rx="5"
            fill="#0c2d48"
            stroke="#38bdf8"
            strokeWidth="1.8"
          />
          <polygon points="45.5,12 52,18.5 45.5,25 39,18.5" fill="#34d399" />
          <circle cx="18.5" cy="45.5" r="5.5" fill="#f43f5e" />
          <path
            d="M18.5 37V40M18.5 51V54M10 45.5H13M24 45.5H27"
            stroke="#fda4af"
            strokeWidth="2"
            strokeLinecap="round"
          />
        </svg>
      );

    case "dragon-tower":
      return (
        <svg viewBox="0 0 64 64" fill="none" aria-hidden="true" className={className}>
          <path
            d="M16 54V22L22 14L27 20L32 10L37 20L42 14L48 22V54H16Z"
            fill="#2d120a"
            stroke="#fb923c"
            strokeWidth="2.6"
            strokeLinejoin="round"
          />
          <rect x="23" y="28" width="18" height="6" rx="2" fill="#f97316" />
          <rect x="23" y="38" width="18" height="6" rx="2" fill="#fbbf24" />
          <path d="M28 54V48C28 46.3 29.8 45 32 45C34.2 45 36 46.3 36 48V54" fill="#fde047" />
        </svg>
      );

    case "coin-flip":
      return (
        <svg viewBox="0 0 64 64" fill="none" aria-hidden="true" className={className}>
          <circle cx="32" cy="32" r="22" fill="#78350f" stroke="#fde047" strokeWidth="3.2" />
          <circle
            cx="32"
            cy="32"
            r="16"
            fill="#d97706"
            stroke="#fef08a"
            strokeWidth="1.5"
            strokeDasharray="4 3"
          />
          <polygon
            points="32,20 35.5,28 44,29 37.5,34.5 39.5,43 32,38.5 24.5,43 26.5,34.5 20,29 28.5,28"
            fill="#fef9c3"
          />
        </svg>
      );

    case "limbo":
      return (
        <svg viewBox="0 0 64 64" fill="none" aria-hidden="true" className={className}>
          <circle cx="32" cy="32" r="23" fill="#082f49" stroke="#22d3ee" strokeWidth="2.6" />
          <polygon
            points="35,12 20,35 31,35 28,52 45,28 34,28"
            fill="#38bdf8"
            stroke="#e0f2fe"
            strokeWidth="1.8"
            strokeLinejoin="round"
          />
        </svg>
      );

    case "slide":
      return (
        <svg viewBox="0 0 64 64" fill="none" aria-hidden="true" className={className}>
          <rect
            x="6"
            y="18"
            width="52"
            height="28"
            rx="7"
            fill="#0f172a"
            stroke="#fbbf24"
            strokeWidth="2.4"
          />
          <rect
            x="10"
            y="23"
            width="12"
            height="18"
            rx="3"
            fill="#4c1d95"
            stroke="#a78bfa"
            strokeWidth="1.2"
          />
          <rect
            x="26"
            y="23"
            width="12"
            height="18"
            rx="3"
            fill="#78350f"
            stroke="#fde047"
            strokeWidth="1.8"
          />
          <rect
            x="42"
            y="23"
            width="12"
            height="18"
            rx="3"
            fill="#164e63"
            stroke="#22d3ee"
            strokeWidth="1.2"
          />
          <polygon points="32,12 27,18 37,18" fill="#fde047" />
          <polygon points="32,52 27,46 37,46" fill="#fde047" />
        </svg>
      );

    case "scratch-card":
      return (
        <svg viewBox="0 0 64 64" fill="none" aria-hidden="true" className={className}>
          <rect
            x="10"
            y="10"
            width="44"
            height="44"
            rx="9"
            fill="#451a03"
            stroke="#fbbf24"
            strokeWidth="2.6"
          />
          <rect
            x="16"
            y="16"
            width="13"
            height="13"
            rx="3"
            fill="#d97706"
            stroke="#fef08a"
            strokeWidth="1.2"
          />
          <rect
            x="35"
            y="16"
            width="13"
            height="13"
            rx="3"
            fill="#064e3b"
            stroke="#34d399"
            strokeWidth="1.5"
          />
          <rect
            x="16"
            y="35"
            width="13"
            height="13"
            rx="3"
            fill="#064e3b"
            stroke="#34d399"
            strokeWidth="1.5"
          />
          <rect
            x="35"
            y="35"
            width="13"
            height="13"
            rx="3"
            fill="#d97706"
            stroke="#fef08a"
            strokeWidth="1.2"
          />
          <path
            d="M19 44L45 18"
            stroke="#fef08a"
            strokeWidth="2.4"
            strokeLinecap="round"
            strokeDasharray="3 4"
          />
        </svg>
      );

    case "dice":
      return (
        <svg viewBox="0 0 64 64" fill="none" aria-hidden="true" className={className}>
          <rect
            x="12"
            y="12"
            width="40"
            height="40"
            rx="10"
            fill="#064e3b"
            stroke="#34d399"
            strokeWidth="2.8"
          />
          <circle cx="23" cy="23" r="3.5" fill="#ecfdf5" />
          <circle cx="41" cy="23" r="3.5" fill="#ecfdf5" />
          <circle cx="32" cy="32" r="3.8" fill="#fde047" />
          <circle cx="23" cy="41" r="3.5" fill="#ecfdf5" />
          <circle cx="41" cy="41" r="3.5" fill="#ecfdf5" />
        </svg>
      );

    case "wheel":
      return (
        <svg viewBox="0 0 64 64" fill="none" aria-hidden="true" className={className}>
          <circle cx="32" cy="34" r="22" fill="#2e1065" stroke="#e879f9" strokeWidth="3" />
          <path
            d="M32 12V56M10 34H54M16.5 18.5L47.5 49.5M47.5 18.5L16.5 49.5"
            stroke="#f0abfc"
            strokeWidth="1.6"
            strokeOpacity="0.65"
          />
          <circle cx="32" cy="34" r="6" fill="#fde047" stroke="#ffffff" strokeWidth="1.6" />
          <polygon points="32,14 27,5 37,5" fill="#fbbf24" />
        </svg>
      );

    case "keno":
      return (
        <svg viewBox="0 0 64 64" fill="none" aria-hidden="true" className={className}>
          <rect
            x="8"
            y="8"
            width="21"
            height="21"
            rx="5"
            fill="#0f172a"
            stroke="#2dd4bf"
            strokeWidth="1.6"
          />
          <rect
            x="35"
            y="8"
            width="21"
            height="21"
            rx="5"
            fill="#0d9488"
            stroke="#99f6e4"
            strokeWidth="2"
          />
          <rect
            x="8"
            y="35"
            width="21"
            height="21"
            rx="5"
            fill="#0d9488"
            stroke="#99f6e4"
            strokeWidth="2"
          />
          <rect
            x="35"
            y="35"
            width="21"
            height="21"
            rx="5"
            fill="#0f172a"
            stroke="#2dd4bf"
            strokeWidth="1.6"
          />
          <text x="18.5" y="23" textAnchor="middle" fill="#94a3b8" fontSize="11" fontWeight="800">
            7
          </text>
          <text x="45.5" y="23" textAnchor="middle" fill="#ffffff" fontSize="11" fontWeight="900">
            14
          </text>
          <text x="18.5" y="50" textAnchor="middle" fill="#ffffff" fontSize="11" fontWeight="900">
            21
          </text>
          <text x="45.5" y="50" textAnchor="middle" fill="#94a3b8" fontSize="11" fontWeight="800">
            35
          </text>
        </svg>
      );

    case "video-poker":
      return (
        <svg viewBox="0 0 64 64" fill="none" aria-hidden="true" className={className}>
          <rect
            x="8"
            y="14"
            width="24"
            height="36"
            rx="4.5"
            fill="#1e3a8a"
            stroke="#60a5fa"
            strokeWidth="2"
          />
          <rect
            x="20"
            y="11"
            width="24"
            height="36"
            rx="4.5"
            fill="#f8fafc"
            stroke="#93c5fd"
            strokeWidth="2"
          />
          <rect
            x="32"
            y="14"
            width="24"
            height="36"
            rx="4.5"
            fill="#f8fafc"
            stroke="#fbbf24"
            strokeWidth="2.2"
          />
          <text x="44" y="36" textAnchor="middle" fill="#0f172a" fontSize="15" fontWeight="900">
            ♠
          </text>
          <text x="32" y="31" textAnchor="middle" fill="#dc2626" fontSize="13" fontWeight="900">
            ♥
          </text>
        </svg>
      );

    case "baccarat":
      return (
        <svg viewBox="0 0 64 64" fill="none" aria-hidden="true" className={className}>
          <rect
            x="8"
            y="14"
            width="26"
            height="36"
            rx="5"
            fill="#1e3a8a"
            stroke="#60a5fa"
            strokeWidth="2.2"
          />
          <rect
            x="30"
            y="14"
            width="26"
            height="36"
            rx="5"
            fill="#7f1d1d"
            stroke="#f87171"
            strokeWidth="2.2"
          />
          <text x="21" y="37" textAnchor="middle" fill="#dbeafe" fontSize="15" fontWeight="900">
            P
          </text>
          <text x="43" y="37" textAnchor="middle" fill="#fee2e2" fontSize="15" fontWeight="900">
            B
          </text>
          <circle cx="32" cy="14" r="6" fill="#064e3b" stroke="#fde047" strokeWidth="1.8" />
          <text x="32" y="17.5" textAnchor="middle" fill="#fde047" fontSize="9" fontWeight="900">
            9
          </text>
        </svg>
      );

    case "hilo":
      return (
        <svg viewBox="0 0 64 64" fill="none" aria-hidden="true" className={className}>
          <rect
            x="18"
            y="11"
            width="28"
            height="42"
            rx="6"
            fill="#f8fafc"
            stroke="#818cf8"
            strokeWidth="2.5"
          />
          <polygon points="32,19 40,29 24,29" fill="#10b981" />
          <polygon points="32,45 40,35 24,35" fill="#f43f5e" />
        </svg>
      );

    case "sic-bo":
      return (
        <svg viewBox="0 0 64 64" fill="none" aria-hidden="true" className={className}>
          <path
            d="M10 46C10 24 19 12 32 12C45 12 54 24 54 46"
            fill="#1e293b"
            fillOpacity="0.65"
            stroke="#e2e8f0"
            strokeWidth="2.2"
          />
          <rect x="16" y="30" width="14" height="14" rx="3" fill="#ffffff" />
          <circle cx="23" cy="37" r="2.2" fill="#dc2626" />
          <rect x="34" y="30" width="14" height="14" rx="3" fill="#ffffff" />
          <circle cx="38" cy="34" r="1.6" fill="#0f172a" />
          <circle cx="44" cy="40" r="1.6" fill="#0f172a" />
          <rect x="25" y="19" width="14" height="14" rx="3" fill="#ffffff" />
          <circle cx="29" cy="23" r="1.5" fill="#dc2626" />
          <circle cx="35" cy="23" r="1.5" fill="#dc2626" />
          <circle cx="29" cy="29" r="1.5" fill="#dc2626" />
          <circle cx="35" cy="29" r="1.5" fill="#dc2626" />
          <rect
            x="8"
            y="45"
            width="48"
            height="8"
            rx="4"
            fill="#78350f"
            stroke="#f59e0b"
            strokeWidth="2"
          />
        </svg>
      );

    case "durak":
      return (
        <svg viewBox="0 0 64 64" fill="none" aria-hidden="true" className={className}>
          <rect
            x="9"
            y="14"
            width="28"
            height="40"
            rx="5.5"
            transform="rotate(-11 9 14)"
            fill="#1e1b4b"
            stroke="#fbbf24"
            strokeWidth="2.2"
          />
          <rect
            x="24"
            y="10"
            width="30"
            height="44"
            rx="6"
            transform="rotate(6 24 10)"
            fill="#fffbeb"
            stroke="#f43f5e"
            strokeWidth="2.4"
          />
          <text
            x="38"
            y="25"
            textAnchor="middle"
            fill="#e11d48"
            fontSize="11"
            fontWeight="900"
            transform="rotate(6 38 25)"
          >
            A
          </text>
          <text
            x="37"
            y="43"
            textAnchor="middle"
            fill="#e11d48"
            fontSize="19"
            fontWeight="900"
            transform="rotate(6 37 43)"
          >
            ♥
          </text>
          <polygon
            points="16,13 20,7 24,11 28,7 32,13 30,17 18,17"
            fill="#fbbf24"
            stroke="#92400e"
            strokeWidth="1.2"
          />
        </svg>
      );

    case "backgammon":
      return (
        <svg viewBox="0 0 64 64" fill="none" aria-hidden="true" className={className}>
          <rect
            x="6"
            y="10"
            width="52"
            height="44"
            rx="7"
            fill="#3b1f14"
            stroke="#f59e0b"
            strokeWidth="2.6"
          />
          <rect x="10" y="14" width="20" height="36" rx="3" fill="#064e3b" />
          <rect x="34" y="14" width="20" height="36" rx="3" fill="#064e3b" />
          <polygon points="12,14 18,14 15,30" fill="#d97706" />
          <polygon points="22,14 28,14 25,30" fill="#1e293b" />
          <polygon points="36,14 42,14 39,30" fill="#d97706" />
          <polygon points="46,14 52,14 49,30" fill="#1e293b" />
          <polygon points="12,50 18,50 15,34" fill="#1e293b" />
          <polygon points="22,50 28,50 25,34" fill="#d97706" />
          <polygon points="36,50 42,50 39,34" fill="#1e293b" />
          <polygon points="46,50 52,50 49,34" fill="#d97706" />
          <circle cx="15" cy="19" r="3" fill="#fef3c7" stroke="#d97706" strokeWidth="1" />
          <circle cx="49" cy="45" r="3" fill="#1e293b" stroke="#f43f5e" strokeWidth="1" />
        </svg>
      );

    case "joker":
      return (
        <svg viewBox="0 0 64 64" fill="none" aria-hidden="true" className={className}>
          <rect
            x="10"
            y="8"
            width="44"
            height="48"
            rx="8"
            fill="#1e1038"
            stroke="#c084fc"
            strokeWidth="2.6"
          />
          <rect
            x="15"
            y="13"
            width="34"
            height="38"
            rx="5"
            fill="#2e1065"
            stroke="#fbbf24"
            strokeWidth="1.4"
          />
          <path
            d="M20 34L25 22L32 29L39 22L44 34Z"
            fill="#fbbf24"
            stroke="#fef3c7"
            strokeWidth="1.4"
            strokeLinejoin="round"
          />
          <circle cx="25" cy="20" r="2.2" fill="#e879f9" />
          <circle cx="32" cy="18" r="2.5" fill="#fde047" />
          <circle cx="39" cy="20" r="2.2" fill="#e879f9" />
          <text x="32" y="45" textAnchor="middle" fill="#fde68a" fontSize="10" fontWeight="900">
            6♠ 6♣
          </text>
        </svg>
      );

    case "domino":
      return (
        <svg viewBox="0 0 64 64" fill="none" aria-hidden="true" className={className}>
          <rect
            x="6"
            y="6"
            width="52"
            height="52"
            rx="12"
            fill="#09241e"
            stroke="#10b981"
            strokeWidth="2.4"
          />
          {/* Sculpted tilted ivory [6|5] domino tile */}
          <g transform="rotate(-14 32 32)">
            <rect
              x="20"
              y="10"
              width="24"
              height="44"
              rx="4.5"
              fill="#faf6eb"
              stroke="#d97706"
              strokeWidth="2"
            />
            <line x1="23" y1="32" x2="41" y2="32" stroke="#c2a36b" strokeWidth="1.8" />
            <circle cx="32" cy="32" r="1.8" fill="#d97706" />
            {/* Top half: 6 pips */}
            <circle cx="26.5" cy="15.5" r="2" fill="#0f172a" />
            <circle cx="37.5" cy="15.5" r="2" fill="#0f172a" />
            <circle cx="26.5" cy="21" r="2" fill="#0f172a" />
            <circle cx="37.5" cy="21" r="2" fill="#0f172a" />
            <circle cx="26.5" cy="26.5" r="2" fill="#0f172a" />
            <circle cx="37.5" cy="26.5" r="2" fill="#0f172a" />
            {/* Bottom half: 5 pips (crimson/emerald) */}
            <circle cx="26.5" cy="38" r="2" fill="#059669" />
            <circle cx="37.5" cy="38" r="2" fill="#059669" />
            <circle cx="32" cy="43" r="2.1" fill="#dc2626" />
            <circle cx="26.5" cy="48" r="2" fill="#059669" />
            <circle cx="37.5" cy="48" r="2" fill="#059669" />
          </g>
        </svg>
      );

    case "bura":
      return (
        <svg viewBox="0 0 64 64" fill="none" aria-hidden="true" className={className}>
          <rect
            x="6"
            y="6"
            width="52"
            height="52"
            rx="12"
            fill="#2b0c16"
            stroke="#fbbf24"
            strokeWidth="2.4"
          />
          {/* Left fanned card */}
          <g transform="rotate(-14 24 38)">
            <rect
              x="12"
              y="17"
              width="20"
              height="28"
              rx="4"
              fill="#fffbeb"
              stroke="#d97706"
              strokeWidth="1.6"
            />
            <text x="16" y="27" fill="#dc2626" fontSize="8" fontWeight="900">
              A♥
            </text>
          </g>
          {/* Right fanned card */}
          <g transform="rotate(14 40 38)">
            <rect
              x="32"
              y="17"
              width="20"
              height="28"
              rx="4"
              fill="#fffbeb"
              stroke="#d97706"
              strokeWidth="1.6"
            />
            <text x="36" y="27" fill="#0f172a" fontSize="8" fontWeight="900">
              10♠
            </text>
          </g>
          {/* Center highlighted gold trump card */}
          <rect
            x="21"
            y="13"
            width="22"
            height="32"
            rx="4.5"
            fill="#fef3c7"
            stroke="#f59e0b"
            strokeWidth="2.2"
          />
          <text x="32" y="25" textAnchor="middle" fill="#b91c1c" fontSize="9" fontWeight="900">
            31
          </text>
          <text x="32" y="38" textAnchor="middle" fill="#dc2626" fontSize="13" fontWeight="900">
            ♦
          </text>
          {/* Davi gold badge */}
          <circle cx="48" cy="48" r="8.5" fill="#7f1d1d" stroke="#fbbf24" strokeWidth="1.8" />
          <text x="48" y="51" textAnchor="middle" fill="#fde68a" fontSize="8.5" fontWeight="900">
            ×2
          </text>
        </svg>
      );

    case "chess":
      return (
        <svg viewBox="0 0 64 64" fill="none" aria-hidden="true" className={className}>
          <rect
            x="6"
            y="6"
            width="52"
            height="52"
            rx="12"
            fill="#24160e"
            stroke="#d97706"
            strokeWidth="2.4"
          />
          {/* Subtle 2x2 checkered corner inlay */}
          <rect x="11" y="11" width="21" height="21" rx="3" fill="#f0d9b5" fillOpacity="0.16" />
          <rect x="32" y="32" width="21" height="21" rx="3" fill="#f0d9b5" fillOpacity="0.16" />
          {/* Sculpted Gold-Trimmed Staunton Knight */}
          <path
            d="M20 48H44V52H20V48ZM22 45C22 36 26 29 31 24L27 20L32 14L36 18C43 19 46 25 46 30L42 33C39 32 37 31 35 29C39 34 41 40 42 45H22Z"
            fill="#fbf6ea"
            stroke="#d97706"
            strokeWidth="2"
            strokeLinejoin="round"
          />
          <circle cx="38" cy="23" r="1.8" fill="#1e1b18" />
        </svg>
      );

    case "checkers":
      return (
        <svg viewBox="0 0 64 64" fill="none" aria-hidden="true" className={className}>
          <rect
            x="6"
            y="6"
            width="52"
            height="52"
            rx="14"
            fill="#1f140d"
            stroke="#f59e0b"
            strokeWidth="2.4"
          />
          <rect x="12" y="12" width="20" height="20" rx="3" fill="#452715" />
          <rect x="32" y="32" width="20" height="20" rx="3" fill="#452715" />
          <rect x="32" y="12" width="20" height="20" rx="3" fill="#e7d3b1" fillOpacity="0.22" />
          <rect x="12" y="32" width="20" height="20" rx="3" fill="#e7d3b1" fillOpacity="0.22" />
          <circle cx="22" cy="22" r="7.5" fill="#f8fafc" stroke="#cbd5e1" strokeWidth="2" />
          <circle cx="42" cy="42" r="8" fill="#dc2626" stroke="#fbbf24" strokeWidth="2.2" />
          <path d="M38 43L39.5 38.5L42 41L44.5 38.5L46 43H38Z" fill="#fde047" />
        </svg>
      );

    case "word-battle":
      return (
        <svg viewBox="0 0 64 64" fill="none" aria-hidden="true" className={className}>
          <rect
            x="6"
            y="6"
            width="52"
            height="52"
            rx="14"
            fill="#0b132b"
            stroke="#34d399"
            strokeWidth="2.4"
          />
          <rect x="12" y="13" width="18" height="18" rx="4" fill="#10b981" />
          <text
            x="21"
            y="26"
            textAnchor="middle"
            fill="#022c22"
            fontSize="13"
            fontWeight="900"
            fontFamily="system-ui, sans-serif"
          >
            W
          </text>
          <rect x="34" y="13" width="18" height="18" rx="4" fill="#f59e0b" />
          <text
            x="43"
            y="26"
            textAnchor="middle"
            fill="#451a03"
            fontSize="13"
            fontWeight="900"
            fontFamily="system-ui, sans-serif"
          >
            O
          </text>
          <rect x="12" y="34" width="18" height="18" rx="4" fill="#334155" stroke="#64748b" />
          <text
            x="21"
            y="47"
            textAnchor="middle"
            fill="#e2e8f0"
            fontSize="13"
            fontWeight="900"
            fontFamily="system-ui, sans-serif"
          >
            R
          </text>
          <rect x="34" y="34" width="18" height="18" rx="4" fill="#10b981" />
          <text
            x="43"
            y="47"
            textAnchor="middle"
            fill="#022c22"
            fontSize="13"
            fontWeight="900"
            fontFamily="system-ui, sans-serif"
          >
            D
          </text>
        </svg>
      );

    case "feud":
      return (
        <svg viewBox="0 0 64 64" fill="none" aria-hidden="true" className={className}>
          <rect
            x="6"
            y="6"
            width="52"
            height="52"
            rx="14"
            fill="#0b1638"
            stroke="#fbbf24"
            strokeWidth="2.4"
          />
          <rect
            x="11"
            y="12"
            width="42"
            height="27"
            rx="7"
            fill="#172b6b"
            stroke="#f59e0b"
            strokeWidth="2"
          />
          <rect x="15" y="16" width="16" height="5" rx="2" fill="#38bdf8" />
          <rect x="33" y="16" width="16" height="5" rx="2" fill="#fbbf24" />
          <rect
            x="15"
            y="23"
            width="16"
            height="5"
            rx="2"
            fill="#1e3a8a"
            stroke="#60a5fa"
            strokeWidth="1"
          />
          <rect
            x="33"
            y="23"
            width="16"
            height="5"
            rx="2"
            fill="#1e3a8a"
            stroke="#60a5fa"
            strokeWidth="1"
          />
          <rect x="15" y="30" width="16" height="5" rx="2" fill="#38bdf8" />
          <rect
            x="33"
            y="30"
            width="16"
            height="5"
            rx="2"
            fill="#1e3a8a"
            stroke="#60a5fa"
            strokeWidth="1"
          />
          <circle cx="32" cy="48" r="7" fill="#ef4444" stroke="#fde047" strokeWidth="2.2" />
          <circle cx="30" cy="46" r="2.2" fill="#fecaca" />
        </svg>
      );

    case "billiards":
      return (
        <svg viewBox="0 0 64 64" fill="none" aria-hidden="true" className={className}>
          <rect
            x="6"
            y="6"
            width="52"
            height="52"
            rx="14"
            fill="#062e24"
            stroke="#10b981"
            strokeWidth="2.4"
          />
          {/* Subtle cue stick diagonal behind the 8-ball */}
          <line
            x1="12"
            y1="52"
            x2="52"
            y2="12"
            stroke="#d97706"
            strokeWidth="4.2"
            strokeLinecap="round"
          />
          <line
            x1="44"
            y1="20"
            x2="52"
            y2="12"
            stroke="#fde68a"
            strokeWidth="3.2"
            strokeLinecap="round"
          />
          <circle cx="52.5" cy="11.5" r="2.1" fill="#38bdf8" />
          {/* Glossy 3D Black 8-Ball */}
          <circle cx="32" cy="33" r="17.5" fill="#0b0f19" stroke="#334155" strokeWidth="1.8" />
          <ellipse cx="26" cy="24" rx="5.5" ry="3.2" fill="#ffffff" fillOpacity="0.24" />
          <circle cx="33" cy="34" r="8.2" fill="#f8fafc" />
          <text x="33" y="38.2" textAnchor="middle" fill="#0b0f19" fontSize="12.5" fontWeight="900">
            8
          </text>
        </svg>
      );

    case "impostor":
      return (
        <svg viewBox="0 0 64 64" fill="none" aria-hidden="true" className={className}>
          <rect
            x="6"
            y="6"
            width="52"
            height="52"
            rx="14"
            fill="#0b1024"
            stroke="#f43f5e"
            strokeWidth="2.4"
          />
          {/* Backpack */}
          <rect
            x="14"
            y="24"
            width="8"
            height="19"
            rx="4"
            fill="#991b1b"
            stroke="#020617"
            strokeWidth="2.4"
          />
          {/* Legs */}
          <rect
            x="22"
            y="42"
            width="9"
            height="11"
            rx="4"
            fill="#b91c1c"
            stroke="#020617"
            strokeWidth="2.4"
          />
          <rect
            x="34"
            y="42"
            width="9"
            height="11"
            rx="4"
            fill="#ef4444"
            stroke="#020617"
            strokeWidth="2.4"
          />
          {/* Bean Body */}
          <rect
            x="20"
            y="14"
            width="25"
            height="32"
            rx="12"
            fill="#ef4444"
            stroke="#020617"
            strokeWidth="2.6"
          />
          {/* Glossy Visor */}
          <rect
            x="30"
            y="20"
            width="17"
            height="11"
            rx="5.5"
            fill="#7dd3fc"
            stroke="#020617"
            strokeWidth="2.4"
          />
          <rect x="33" y="22.5" width="10" height="3.5" rx="1.8" fill="#ffffff" fillOpacity="0.8" />
        </svg>
      );

    case "dragon-tiger":
      return (
        <svg viewBox="0 0 64 64" fill="none" aria-hidden="true" className={className}>
          <path d="M8 14H30V50H8V14Z" fill="#4c0519" stroke="#f43f5e" strokeWidth="2.2" />
          <path d="M34 14H56V50H34V14Z" fill="#451a03" stroke="#f59e0b" strokeWidth="2.2" />
          <text x="19" y="37" textAnchor="middle" fill="#fda4af" fontSize="15" fontWeight="900">
            D
          </text>
          <text x="45" y="37" textAnchor="middle" fill="#fde68a" fontSize="15" fontWeight="900">
            T
          </text>
          <circle cx="32" cy="32" r="8" fill="#0f172a" stroke="#fde047" strokeWidth="2" />
          <text x="32" y="35" textAnchor="middle" fill="#fde047" fontSize="8" fontWeight="900">
            VS
          </text>
        </svg>
      );

    default:
      return (
        <svg viewBox="0 0 64 64" fill="none" aria-hidden="true" className={className}>
          <polygon
            points="32,10 54,32 32,54 10,32"
            fill="#10b981"
            stroke="#a7f3d0"
            strokeWidth="2.4"
          />
        </svg>
      );
  }
}
