import React from 'react';

interface CampusOSLogoProps {
  className?: string;
  size?: number;
}

export const CampusOSLogo: React.FC<CampusOSLogoProps> = ({
  className = 'w-7 h-7',
  size,
}) => {
  return (
    <img
      src="/campusos-logo.png"
      alt="CampusOS"
      width={size}
      height={size}
      className={`select-none object-contain shrink-0 ${className}`}
      draggable={false}
    />
  );
};
