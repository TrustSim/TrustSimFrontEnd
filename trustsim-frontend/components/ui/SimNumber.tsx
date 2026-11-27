/** The suffix is visually separated without changing the accessible phone number. */
export default function SimNumber({ value }: { value: string }) {
  const digits = value.replace(/\D/g, "");
  if (digits.length !== 10) return <>{value}</>;
  return <span aria-label={digits}>
    <span aria-hidden="true">{digits.slice(0, 4)} <span className="rounded-md bg-[#fff2cf] px-1.5 text-[#8b5c14]">{digits.slice(4, 7)} {digits.slice(7)}</span></span>
  </span>;
}
