import React from 'react';

interface BrandLogoProps {
  align?: 'left' | 'center';
  size?: 'sm' | 'md' | 'lg';
  showTagline?: boolean;
  className?: string;
  invert?: boolean;
}

export const BrandLogo: React.FC<BrandLogoProps> = ({
  align = 'left',
  size = 'md',
  showTagline = true,
  className = '',
  invert = false,
}) => {
  const titleSizeClass =
    size === 'sm'
      ? 'text-[15px] leading-[1.08]'
      : size === 'lg'
      ? 'text-[22px] sm:text-[26px] leading-[1.06]'
      : 'text-[18px] sm:text-[20px] leading-[1.06]';

  const taglineClass =
    size === 'sm'
      ? 'text-[9.5px] mt-1'
      : 'text-[10.5px] mt-1.5';

  const primaryTextColor = invert ? 'text-[#042045]' : 'text-[#FEFEFE]';
  const secondaryTextColor = invert ? 'text-[#042045]/70' : 'text-[#A9BAD4]';
  const pinkAccentColor = invert ? 'text-[#C84E6F]' : 'text-[#F3C3CF]';

  return (
    <div
      className={`select-none ${align === 'center' ? 'text-center flex flex-col items-center' : 'text-left'} ${className}`}
    >
      <div className={`font-display tracking-tight ${titleSizeClass} ${primaryTextColor}`}>
        <span className="block">делай</span>
        <span className="block">
          <span className={pinkAccentColor}>&amp;</span> точка<span className={pinkAccentColor}>.</span>
        </span>
      </div>
      {showTagline && (
        <p className={`${taglineClass} font-normal tracking-normal leading-snug ${secondaryTextColor}`}>
          онлайн-школа подготовки к ЕГЭ
        </p>
      )}
    </div>
  );
};
