/** How a number was written: "1.200", "1,200" and "1 200" group thousands; "4,5" and "3.75" have decimals. */
export function readNumber(written: string): { value: number; format: (value: number) => string } {
  const decimalMatch = /([.,])(\d{1,2})$/.exec(written);
  const decimal = decimalMatch && !/[.,]\d{3}$/.test(written) ? decimalMatch[1]! : "";
  const places = decimal ? decimalMatch![2]!.length : 0;
  const whole = decimal ? written.slice(0, -places - 1) : written;
  const grouping = /\D/.exec(whole)?.[0] ?? "";
  const value = Number(whole.replace(/\D/g, "") + (decimal ? `.${decimalMatch![2]}` : ""));
  return {
    value,
    format: (current) => {
      const [integer = "0", fraction] = current.toFixed(places).split(".");
      const grouped = grouping ? integer.replace(/\B(?=(\d{3})+(?!\d))/g, grouping) : integer;
      return fraction ? `${grouped}${decimal}${fraction}` : grouped;
    },
  };
}
