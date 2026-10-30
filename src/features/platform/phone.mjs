// Store telephone numbers as text to preserve leading zeroes and country prefixes.
export const PHONE_PATTERN = "[+]?[0-9]{1,15}";
export const isValidPhone = (value) => value == null || value === "" || /^[+]?[0-9]{1,15}$/.test(value);
export const isPhoneInput = (value) => /^[+]?[0-9]{0,15}$/.test(value);
