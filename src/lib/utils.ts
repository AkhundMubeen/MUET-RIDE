import { clsx, type ClassValue } from "clsx";
import { twMerge } from "tailwind-merge";

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

// Department name to abbreviation mapping (max 4 characters)
const DEPARTMENT_ABBREVIATIONS: Record<string, string> = {
  "Architecture": "ARCH",
  "Artificial Intelligence": "AI",
  "Biomedical Engineering": "BME",
  "Business Administration": "BBA",
  "Chemical Engineering": "CHE",
  "City & Regional Planning": "CRP",
  "Civil Engineering": "CVL",
  "Computer Science": "CS",
  "Computer Systems Engineering": "CSE",
  "Cyber Security": "CYS",
  "Electrical Engineering": "EE",
  "Electronic Engineering": "ECE",
  "Environmental Engineering": "ENV",
  "Industrial Engineering & Management": "IEM",
  "Mechanical Engineering": "ME",
  "Mechatronics Engineering": "MCT",
  "Metallurgy & Materials Engineering": "MME",
  "Mining Engineering": "MNG",
  "Petroleum & Natural Gas Engineering": "PNG",
  "Software Engineering": "SWE",
  "Telecommunication Engineering": "TCE",
  "Textile Engineering": "TXE",
  "USPCAS-E (Energy)": "USPE",
  "USPCAS-W (Water)": "USPW",
  "IICT": "IICT",
  "ORIC": "ORIC",
  "Other": "OTH",
};

/**
 * Get department abbreviation (max 4 characters)
 */
export function getDeptAbbr(department: string | null | undefined): string | null {
  if (!department) return null;
  return DEPARTMENT_ABBREVIATIONS[department] || department.slice(0, 4).toUpperCase();
}

/**
 * Format name with department abbreviation
 * Example: "Mubeen Akhund" + "Software Engineering" => "Mubeen Akhund (SWE)"
 */
export function formatNameWithDept(name: string, department: string | null | undefined): string {
  const abbr = getDeptAbbr(department);
  if (!abbr) return name;
  return `${name} (${abbr})`;
}
