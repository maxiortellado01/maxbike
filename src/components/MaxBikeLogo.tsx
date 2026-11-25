import React from 'react';

interface MaxBikeLogoProps {
  compact?: boolean;
  showText?: boolean;
  className?: string;
}

export const MaxBikeLogo: React.FC<MaxBikeLogoProps> = ({
  compact = false,
  showText = true,
  className = '',
}) => {
  return (
    <span className={`inline-flex flex-col items-center justify-center shrink-0 select-none ${className}`}>
      <span
        className={`flex items-center justify-center bg-[#090E17] border border-slate-700/70 shadow-xs ${
          compact ? 'w-8 h-8 rounded-lg p-1' : 'w-12 h-12 rounded-2xl p-1.5'
        }`}
      >
        <svg
          xmlns="http://www.w3.org/2000/svg"
          viewBox="78 138 356 232"
          fill="none"
          className="w-full h-full"
          aria-hidden="true"
        >
          {/* Sleek road bike tires & inner rims */}
          <circle cx="164" cy="288" r="66" stroke="#F8FAFC" strokeWidth="16" />
          <circle cx="348" cy="288" r="66" stroke="#F8FAFC" strokeWidth="16" />
          <circle cx="164" cy="288" r="46" stroke="#38BDF8" strokeWidth="4" strokeOpacity="0.45" />
          <circle cx="348" cy="288" r="46" stroke="#38BDF8" strokeWidth="4" strokeOpacity="0.45" />
          {/* Racing road diamond frame + aero fork */}
          <path
            d="M164 288 L242 288 L314 194 L216 194 L164 288 M242 288 L206 160 M310 182 L348 288"
            stroke="#38BDF8"
            strokeWidth="17"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
          {/* Aero stem and curved road drop handlebars */}
          <path
            d="M310 182 L305 158 L336 158 C366 158 368 206 336 206 L322 206"
            stroke="#F8FAFC"
            strokeWidth="15"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
          {/* Racing saddle & crankset accent */}
          <path d="M178 160 L224 160" stroke="#FB923C" strokeWidth="16" strokeLinecap="round" />
          <circle cx="242" cy="288" r="15" fill="#FB923C" />
          <circle cx="164" cy="288" r="11" fill="#38BDF8" />
          <circle cx="348" cy="288" r="11" fill="#38BDF8" />
        </svg>
      </span>
      {showText && (
        <span
          className={`font-display font-extrabold tracking-tight leading-none text-slate-900 dark:text-white ${
            compact ? 'mt-0.5 text-[10px]' : 'mt-1.5 text-sm'
          }`}
        >
          MaxBike
        </span>
      )}
    </span>
  );
};
