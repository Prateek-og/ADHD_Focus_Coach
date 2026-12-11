/**
 * The buddy drawn as SVG, exactly as in docs/design/v2/system/BuddyMoods.dc.html.
 * Only the parts that change with the mood differ; the body is shared.
 * Replaced by the Rive file in Phase 5 (see Buddy.js).
 */
const INK = '#2B2A33';
const FUR = '#FFC93C';
const SHADE = '#F2A81D';

function Base() {
  return (
    <>
      <ellipse cx="60" cy="114" rx="34" ry="5" fill="#000" opacity=".07" />
      <path d="M33 34L27 9l23 15zM87 34l6-25-23 15z" fill={SHADE} />
      <path d="M60 20c27 0 44 20 44 48 0 29-19 44-44 44S16 97 16 68c0-28 17-48 44-48z" fill={FUR} />
      <path d="M100 76c-3 22-19 35-40 36 20-7 31-21 33-43z" fill={SHADE} opacity=".45" />
      <ellipse cx="60" cy="86" rx="23" ry="19" fill="#FFE6A1" />
      <ellipse cx="44" cy="111" rx="11" ry="5.5" fill={SHADE} />
      <ellipse cx="76" cy="111" rx="11" ry="5.5" fill={SHADE} />
    </>
  );
}

const Cheeks = () => (
  <>
    <ellipse cx="34" cy="68" rx="6.5" ry="4.5" fill="#FF9F8A" opacity=".7" />
    <ellipse cx="86" cy="68" rx="6.5" ry="4.5" fill="#FF9F8A" opacity=".7" />
  </>
);
const LeftArm = () => <ellipse cx="22" cy="78" rx="7" ry="11" fill={SHADE} transform="rotate(25 22 78)" />;
const OpenEyes = () => (
  <>
    <circle cx="46" cy="56" r="6.5" fill={INK} />
    <circle cx="74" cy="56" r="6.5" fill={INK} />
    <circle cx="48.2" cy="53.6" r="2.2" fill="#fff" />
    <circle cx="76.2" cy="53.6" r="2.2" fill="#fff" />
  </>
);
const Smile = () => <path d="M51 70q9 9 18 0" stroke={INK} strokeWidth="3.4" fill="none" strokeLinecap="round" />;

/** What each mood draws before the cheeks (arms, props) and after them (face). */
const MOOD_PARTS = {
  idle: {
    arms: <><LeftArm /><ellipse cx="98" cy="78" rx="7" ry="11" fill={SHADE} transform="rotate(-25 98 78)" /></>,
    face: <><OpenEyes /><Smile /></>,
  },
  wave: {
    arms: <><LeftArm /><ellipse className="buddy-wave-arm" cx="103" cy="42" rx="7" ry="12" fill={SHADE} transform="rotate(-25 103 42)" /></>,
    face: <><OpenEyes /><Smile /></>,
  },
  focus: {
    arms: null,
    face: (
      <>
        <circle cx="46" cy="60" r="5.5" fill={INK} />
        <circle cx="74" cy="60" r="5.5" fill={INK} />
        <circle cx="47.6" cy="58.4" r="1.8" fill="#fff" />
        <circle cx="75.6" cy="58.4" r="1.8" fill="#fff" />
        <path d="M55 72q5 3 10 0" stroke={INK} strokeWidth="3.2" fill="none" strokeLinecap="round" />
        <rect x="38" y="76" width="44" height="30" rx="4" fill="#fff" stroke={SHADE} strokeWidth="3" />
        <path d="M45 85h30M45 92h30M45 99h18" stroke="#C9BFAA" strokeWidth="2.5" strokeLinecap="round" />
        <ellipse cx="36" cy="92" rx="7" ry="7" fill={SHADE} />
        <ellipse cx="84" cy="92" rx="7" ry="7" fill={SHADE} />
      </>
    ),
  },
  cheer: {
    arms: (
      <>
        <ellipse cx="16" cy="44" rx="7" ry="12" fill={SHADE} transform="rotate(28 16 44)" />
        <ellipse cx="104" cy="44" rx="7" ry="12" fill={SHADE} transform="rotate(-28 104 44)" />
      </>
    ),
    face: (
      <>
        <path d="M39 57q7-9 14 0M67 57q7-9 14 0" stroke={INK} strokeWidth="4" fill="none" strokeLinecap="round" />
        <path d="M50 70q10 16 20 0z" fill={INK} />
        <path d="M54 76q6 4 12 0" fill="#FF8A7A" />
        <path className="buddy-sparkle" d="M12 18l2 5 5 2-5 2-2 5-2-5-5-2 5-2zM104 10l1.5 4 4 1.5-4 1.5-1.5 4-1.5-4-4-1.5 4-1.5z" fill={FUR} />
      </>
    ),
  },
  encourage: {
    arms: (
      <>
        <LeftArm />
        <ellipse cx="100" cy="70" rx="8" ry="8" fill={SHADE} />
        <rect x="96" y="54" width="8" height="14" rx="4" fill={SHADE} />
      </>
    ),
    face: <><OpenEyes /><Smile /></>,
  },
  think: {
    arms: <><LeftArm /><ellipse cx="78" cy="82" rx="8" ry="7" fill={SHADE} /></>,
    face: (
      <>
        <circle cx="49" cy="53" r="6" fill={INK} />
        <circle cx="77" cy="53" r="6" fill={INK} />
        <circle cx="51" cy="51" r="2" fill="#fff" />
        <circle cx="79" cy="51" r="2" fill="#fff" />
        <path d="M54 73h10" stroke={INK} strokeWidth="3.2" strokeLinecap="round" />
      </>
    ),
  },
  rest: {
    arms: <><LeftArm /><ellipse cx="98" cy="78" rx="7" ry="11" fill={SHADE} transform="rotate(-25 98 78)" /></>,
    face: (
      <>
        <path d="M39 55q7 6 14 0M67 55q7 6 14 0" stroke={INK} strokeWidth="4" fill="none" strokeLinecap="round" />
        <ellipse cx="60" cy="73" rx="3.5" ry="3" fill={INK} />
        {/* "z z", drawn as lines so no letters sit inside the picture */}
        <path className="buddy-zz" d="M92 19h9l-9 11h9M104 7h7l-7 9h7" stroke="#5E5A6B" strokeWidth="2.6" fill="none" strokeLinecap="round" strokeLinejoin="round" />
      </>
    ),
  },
};

/** Accessories, in the buddy's own flat style (the cap is from the Me design). */
function Accessory({ id, layer }) {
  if (id === 'scarf' && layer === 'body') {
    return (
      <g>
        <path d="M27 79Q60 95 93 79l2 9Q60 106 25 88z" fill="#E8524A" />
        <path d="M74 92l9 17-10 2-7-16z" fill="#C93C35" />
      </g>
    );
  }
  if (id === 'bow' && layer === 'body') {
    return (
      <g>
        <path d="M60 81L48 74v14zM60 81l12-7v14z" fill="#7B5CD6" />
        <circle cx="60" cy="81" r="3.5" fill="#5B3FA8" />
      </g>
    );
  }
  if (id === 'cap' && layer === 'head') {
    return (
      <g>
        <path d="M34 34a26 22 0 0152 0z" fill="#3D8BFF" />
        <path d="M80 33h22a4 4 0 01-4 6H80z" fill="#2F6FD6" />
        <circle cx="60" cy="13" r="4" fill="#fff" />
      </g>
    );
  }
  if (id === 'glasses' && layer === 'head') {
    return (
      <g fill="#fff" fillOpacity=".25" stroke={INK} strokeWidth="3">
        <circle cx="46" cy="57" r="10" />
        <circle cx="74" cy="57" r="10" />
        <path d="M56 56q4-3 8 0M36 55l-9-4M84 55l9-4" fill="none" strokeLinecap="round" />
      </g>
    );
  }
  return null;
}

export default function BuddySvg({ mood = 'idle', size = 120, accessory = 'none' }) {
  const parts = MOOD_PARTS[mood] || MOOD_PARTS.idle;
  return (
    <svg width={size} height={size} viewBox="0 0 120 120" aria-hidden="true" focusable="false" style={{ display: 'block' }}>
      <Base />
      <Accessory id={accessory} layer="body" />
      {parts.arms}
      <Cheeks />
      {parts.face}
      <Accessory id={accessory} layer="head" />
    </svg>
  );
}
