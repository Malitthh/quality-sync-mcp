const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'] as const;

/** QMetry wants "05/Mar/2027 00:00". The input is a checked ISO date, such as 2027-03-05. */
export const toQMetryDate = (isoDate: string): string => {
  const [year, month, day] = isoDate.split('-');
  return `${day}/${MONTHS[Number(month) - 1]}/${year} 00:00`;
};
