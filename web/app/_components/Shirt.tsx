import { useId } from "react";

type Kit = { body: string; sleeve?: string; trim?: string; stripe?: string; half?: string };

/** Home colours by FPL short name. Plain colour blocks only, no crests or sponsors. */
const KITS: Record<string, Kit> = {
  ARS: { body: "#E0131E", sleeve: "#FFFFFF" },
  AVL: { body: "#6C1D45", sleeve: "#9CC7EA" },
  BHA: { body: "#1266B8", stripe: "#FFFFFF" },
  BIR: { body: "#1B4FB4", trim: "#FFFFFF" },
  BLB: { body: "#FFFFFF", half: "#1D5BB8" },
  BOU: { body: "#D3121D", stripe: "#17181A" },
  BRE: { body: "#D6202C", stripe: "#FFFFFF" },
  BUR: { body: "#6E1F3E", sleeve: "#97CBE8" },
  CAR: { body: "#1457B0", trim: "#FFFFFF" },
  CHE: { body: "#1547B0", trim: "#FFFFFF" },
  COV: { body: "#79C1EC", trim: "#FFFFFF" },
  CRY: { body: "#1B458F", stripe: "#D2283A" },
  DER: { body: "#FFFFFF", trim: "#17181A" },
  EVE: { body: "#1A4DA8", trim: "#FFFFFF" },
  FUL: { body: "#FFFFFF", sleeve: "#FFFFFF", trim: "#17181A" },
  HUL: { body: "#F2A11E", stripe: "#17181A" },
  IPS: { body: "#2455C0", sleeve: "#FFFFFF" },
  LEE: { body: "#FFFFFF", trim: "#1D428A" },
  LEI: { body: "#1B4DB0", trim: "#E8B33C" },
  LIV: { body: "#C2101F", trim: "#FFFFFF" },
  LUT: { body: "#F37A21", trim: "#17213F" },
  MCI: { body: "#7DB9E3", trim: "#FFFFFF" },
  MID: { body: "#D8152B", trim: "#FFFFFF" },
  MIL: { body: "#17305E", trim: "#FFFFFF" },
  MUN: { body: "#D31220", trim: "#17181A" },
  NEW: { body: "#FFFFFF", stripe: "#17181A" },
  NFO: { body: "#D4111C", trim: "#FFFFFF" },
  NOR: { body: "#F7E225", trim: "#0A8A4B" },
  PRE: { body: "#FFFFFF", trim: "#17284F" },
  SHU: { body: "#E3202C", stripe: "#FFFFFF" },
  SOU: { body: "#D5202E", stripe: "#FFFFFF" },
  STK: { body: "#D8202E", stripe: "#FFFFFF" },
  SUN: { body: "#E11B2A", stripe: "#FFFFFF" },
  SWA: { body: "#FFFFFF", trim: "#17181A" },
  TOT: { body: "#FFFFFF", trim: "#142250" },
  WAT: { body: "#F8DC2A", trim: "#17181A" },
  WBA: { body: "#17306A", stripe: "#FFFFFF" },
  WHU: { body: "#7A2339", sleeve: "#8EC3E8" },
  WOL: { body: "#F6A821", trim: "#17181A" },
  WRE: { body: "#D31F2B", trim: "#FFFFFF" },
};
const KEEPER: Kit = { body: "#22C58B", trim: "#0B4C38" };
const PLAIN: Kit = { body: "#E8ECF0", trim: "#51606F" };

export default function Shirt({ team, gk = false, className = "h-11 w-11 sm:h-13 sm:w-13" }: { team?: string; gk?: boolean; className?: string }) {
  const id = useId();
  const kit = gk ? KEEPER : (KITS[team ?? ""] ?? PLAIN);
  const sleeve = kit.sleeve ?? kit.body;
  return (
    <svg viewBox="0 0 48 48" className={`${className} drop-shadow-[0_3px_3px_rgba(0,0,0,0.3)]`} aria-hidden="true">
      <clipPath id={id}>
        <path d="M17 5 L13.6 6.9 V41 H34.4 V6.9 L31 5 C30 8.4 27.3 10.5 24 10.5 S18 8.4 17 5Z" />
      </clipPath>
      <path d="M17 5 L6 11 L10 20 L14 18 L15 7Z" fill={sleeve} />
      <path d="M31 5 L42 11 L38 20 L34 18 L33 7Z" fill={sleeve} />
      <g clipPath={`url(#${id})`}>
        <rect x="13" y="4" width="22" height="38" fill={kit.body} />
        {kit.stripe ? [17, 24, 31].map((x) => <rect key={x} x={x - 1.9} y="4" width="3.8" height="38" fill={kit.stripe} />) : null}
        {kit.half ? <rect x="24" y="4" width="11" height="38" fill={kit.half} /> : null}
      </g>
      {kit.trim ? (
        <>
          <path d="M6.7 12.6 L10 20 L12.2 18.9 L8.9 11.4Z" fill={kit.trim} />
          <path d="M41.3 12.6 L38 20 L35.8 18.9 L39.1 11.4Z" fill={kit.trim} />
          <path d="M17 5c1 3.4 3.7 5.5 7 5.5S30 8.4 31 5" fill="none" stroke={kit.trim} strokeWidth="3" />
        </>
      ) : null}
      <path
        d="M17 5 L6 11 L10 20 L14 18 V41 H34 V18 L38 20 L42 11 L31 5 C30 8.4 27.3 10.5 24 10.5 S18 8.4 17 5Z"
        fill="none"
        stroke="#0E1A2B"
        strokeOpacity="0.55"
        strokeWidth="1"
        strokeLinejoin="round"
      />
    </svg>
  );
}
