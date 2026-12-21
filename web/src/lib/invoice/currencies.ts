type Currency = {
  code: string;
  name: string;
  /** Countries and territories that use it, for guessing a visitor's currency. */
  regions?: string;
};

/**
 * Every national currency in circulation under ISO 4217. The standard's other
 * codes (gold, bond units, testing) are left out: nobody invoices in them.
 */
export const CURRENCIES: readonly Currency[] = [
  { code: "AED", name: "UAE Dirham", regions: "AE" },
  { code: "AFN", name: "Afghan Afghani", regions: "AF" },
  { code: "ALL", name: "Albanian Lek", regions: "AL" },
  { code: "AMD", name: "Armenian Dram", regions: "AM" },
  { code: "AOA", name: "Angolan Kwanza", regions: "AO" },
  { code: "ARS", name: "Argentine Peso", regions: "AR" },
  { code: "AUD", name: "Australian Dollar", regions: "AU KI NR TV CX CC NF HM" },
  { code: "AWG", name: "Aruban Florin", regions: "AW" },
  { code: "AZN", name: "Azerbaijani Manat", regions: "AZ" },
  { code: "BAM", name: "Bosnia-Herzegovina Mark", regions: "BA" },
  { code: "BBD", name: "Barbadian Dollar", regions: "BB" },
  { code: "BDT", name: "Bangladeshi Taka", regions: "BD" },
  { code: "BHD", name: "Bahraini Dinar", regions: "BH" },
  { code: "BIF", name: "Burundian Franc", regions: "BI" },
  { code: "BMD", name: "Bermudan Dollar", regions: "BM" },
  { code: "BND", name: "Brunei Dollar", regions: "BN" },
  { code: "BOB", name: "Bolivian Boliviano", regions: "BO" },
  { code: "BRL", name: "Brazilian Real", regions: "BR" },
  { code: "BSD", name: "Bahamian Dollar", regions: "BS" },
  { code: "BTN", name: "Bhutanese Ngultrum", regions: "BT" },
  { code: "BWP", name: "Botswanan Pula", regions: "BW" },
  { code: "BYN", name: "Belarusian Ruble", regions: "BY" },
  { code: "BZD", name: "Belize Dollar", regions: "BZ" },
  { code: "CAD", name: "Canadian Dollar", regions: "CA" },
  { code: "CDF", name: "Congolese Franc", regions: "CD" },
  { code: "CHF", name: "Swiss Franc", regions: "CH LI" },
  { code: "CLP", name: "Chilean Peso", regions: "CL" },
  { code: "CNY", name: "Chinese Yuan", regions: "CN" },
  { code: "COP", name: "Colombian Peso", regions: "CO" },
  { code: "CRC", name: "Costa Rican Colón", regions: "CR" },
  { code: "CUP", name: "Cuban Peso", regions: "CU" },
  { code: "CVE", name: "Cape Verdean Escudo", regions: "CV" },
  { code: "CZK", name: "Czech Koruna", regions: "CZ" },
  { code: "DJF", name: "Djiboutian Franc", regions: "DJ" },
  { code: "DKK", name: "Danish Krone", regions: "DK FO GL" },
  { code: "DOP", name: "Dominican Peso", regions: "DO" },
  { code: "DZD", name: "Algerian Dinar", regions: "DZ" },
  { code: "EGP", name: "Egyptian Pound", regions: "EG" },
  { code: "ERN", name: "Eritrean Nakfa", regions: "ER" },
  { code: "ETB", name: "Ethiopian Birr", regions: "ET" },
  { code: "EUR", name: "Euro", regions: "AD AT AX BE BG BL CY DE EE ES FI FR GF GP GR HR IE IT LT LU LV MC ME MF MQ MT NL PM PT RE SI SK SM TF VA XK YT" },
  { code: "FJD", name: "Fijian Dollar", regions: "FJ" },
  { code: "FKP", name: "Falkland Islands Pound", regions: "FK" },
  { code: "GBP", name: "British Pound", regions: "GB GG IM JE" },
  { code: "GEL", name: "Georgian Lari", regions: "GE" },
  { code: "GHS", name: "Ghanaian Cedi", regions: "GH" },
  { code: "GIP", name: "Gibraltar Pound", regions: "GI" },
  { code: "GMD", name: "Gambian Dalasi", regions: "GM" },
  { code: "GNF", name: "Guinean Franc", regions: "GN" },
  { code: "GTQ", name: "Guatemalan Quetzal", regions: "GT" },
  { code: "GYD", name: "Guyanaese Dollar", regions: "GY" },
  { code: "HKD", name: "Hong Kong Dollar", regions: "HK" },
  { code: "HNL", name: "Honduran Lempira", regions: "HN" },
  { code: "HTG", name: "Haitian Gourde", regions: "HT" },
  { code: "HUF", name: "Hungarian Forint", regions: "HU" },
  { code: "IDR", name: "Indonesian Rupiah", regions: "ID" },
  { code: "ILS", name: "Israeli Shekel", regions: "IL PS" },
  { code: "INR", name: "Indian Rupee", regions: "IN" },
  { code: "IQD", name: "Iraqi Dinar", regions: "IQ" },
  { code: "IRR", name: "Iranian Rial", regions: "IR" },
  { code: "ISK", name: "Icelandic Króna", regions: "IS" },
  { code: "JMD", name: "Jamaican Dollar", regions: "JM" },
  { code: "JOD", name: "Jordanian Dinar", regions: "JO" },
  { code: "JPY", name: "Japanese Yen", regions: "JP" },
  { code: "KES", name: "Kenyan Shilling", regions: "KE" },
  { code: "KGS", name: "Kyrgyzstani Som", regions: "KG" },
  { code: "KHR", name: "Cambodian Riel", regions: "KH" },
  { code: "KMF", name: "Comorian Franc", regions: "KM" },
  { code: "KPW", name: "North Korean Won", regions: "KP" },
  { code: "KRW", name: "South Korean Won", regions: "KR" },
  { code: "KWD", name: "Kuwaiti Dinar", regions: "KW" },
  { code: "KYD", name: "Cayman Islands Dollar", regions: "KY" },
  { code: "KZT", name: "Kazakhstani Tenge", regions: "KZ" },
  { code: "LAK", name: "Laotian Kip", regions: "LA" },
  { code: "LBP", name: "Lebanese Pound", regions: "LB" },
  { code: "LKR", name: "Sri Lankan Rupee", regions: "LK" },
  { code: "LRD", name: "Liberian Dollar", regions: "LR" },
  { code: "LSL", name: "Lesotho Loti", regions: "LS" },
  { code: "LYD", name: "Libyan Dinar", regions: "LY" },
  { code: "MAD", name: "Moroccan Dirham", regions: "MA EH" },
  { code: "MDL", name: "Moldovan Leu", regions: "MD" },
  { code: "MGA", name: "Malagasy Ariary", regions: "MG" },
  { code: "MKD", name: "Macedonian Denar", regions: "MK" },
  { code: "MMK", name: "Myanmar Kyat", regions: "MM" },
  { code: "MNT", name: "Mongolian Tugrik", regions: "MN" },
  { code: "MOP", name: "Macanese Pataca", regions: "MO" },
  { code: "MRU", name: "Mauritanian Ouguiya", regions: "MR" },
  { code: "MUR", name: "Mauritian Rupee", regions: "MU" },
  { code: "MVR", name: "Maldivian Rufiyaa", regions: "MV" },
  { code: "MWK", name: "Malawian Kwacha", regions: "MW" },
  { code: "MXN", name: "Mexican Peso", regions: "MX" },
  { code: "MYR", name: "Malaysian Ringgit", regions: "MY" },
  { code: "MZN", name: "Mozambican Metical", regions: "MZ" },
  { code: "NAD", name: "Namibian Dollar", regions: "NA" },
  { code: "NGN", name: "Nigerian Naira", regions: "NG" },
  { code: "NIO", name: "Nicaraguan Córdoba", regions: "NI" },
  { code: "NOK", name: "Norwegian Krone", regions: "NO SJ BV" },
  { code: "NPR", name: "Nepalese Rupee", regions: "NP" },
  { code: "NZD", name: "New Zealand Dollar", regions: "NZ CK NU PN TK" },
  { code: "OMR", name: "Omani Rial", regions: "OM" },
  { code: "PAB", name: "Panamanian Balboa", regions: "PA" },
  { code: "PEN", name: "Peruvian Sol", regions: "PE" },
  { code: "PGK", name: "Papua New Guinean Kina", regions: "PG" },
  { code: "PHP", name: "Philippine Peso", regions: "PH" },
  { code: "PKR", name: "Pakistani Rupee", regions: "PK" },
  { code: "PLN", name: "Polish Zloty", regions: "PL" },
  { code: "PYG", name: "Paraguayan Guarani", regions: "PY" },
  { code: "QAR", name: "Qatari Riyal", regions: "QA" },
  { code: "RON", name: "Romanian Leu", regions: "RO" },
  { code: "RSD", name: "Serbian Dinar", regions: "RS" },
  { code: "RUB", name: "Russian Ruble", regions: "RU" },
  { code: "RWF", name: "Rwandan Franc", regions: "RW" },
  { code: "SAR", name: "Saudi Riyal", regions: "SA" },
  { code: "SBD", name: "Solomon Islands Dollar", regions: "SB" },
  { code: "SCR", name: "Seychellois Rupee", regions: "SC" },
  { code: "SDG", name: "Sudanese Pound", regions: "SD" },
  { code: "SEK", name: "Swedish Krona", regions: "SE" },
  { code: "SGD", name: "Singapore Dollar", regions: "SG" },
  { code: "SHP", name: "St. Helena Pound", regions: "SH AC" },
  { code: "SLE", name: "Sierra Leonean Leone", regions: "SL" },
  { code: "SOS", name: "Somali Shilling", regions: "SO" },
  { code: "SRD", name: "Surinamese Dollar", regions: "SR" },
  { code: "SSP", name: "South Sudanese Pound", regions: "SS" },
  { code: "STN", name: "São Tomé & Príncipe Dobra", regions: "ST" },
  { code: "SVC", name: "Salvadoran Colón" },
  { code: "SYP", name: "Syrian Pound", regions: "SY" },
  { code: "SZL", name: "Swazi Lilangeni", regions: "SZ" },
  { code: "THB", name: "Thai Baht", regions: "TH" },
  { code: "TJS", name: "Tajikistani Somoni", regions: "TJ" },
  { code: "TMT", name: "Turkmenistani Manat", regions: "TM" },
  { code: "TND", name: "Tunisian Dinar", regions: "TN" },
  { code: "TOP", name: "Tongan Paʻanga", regions: "TO" },
  { code: "TRY", name: "Turkish Lira", regions: "TR" },
  { code: "TTD", name: "Trinidad & Tobago Dollar", regions: "TT" },
  { code: "TWD", name: "New Taiwan Dollar", regions: "TW" },
  { code: "TZS", name: "Tanzanian Shilling", regions: "TZ" },
  { code: "UAH", name: "Ukrainian Hryvnia", regions: "UA" },
  { code: "UGX", name: "Ugandan Shilling", regions: "UG" },
  { code: "USD", name: "US Dollar", regions: "US AS BQ EC FM GU IO MH MP PR PW SV TC TL UM VG VI" },
  { code: "UYU", name: "Uruguayan Peso", regions: "UY" },
  { code: "UZS", name: "Uzbekistani Som", regions: "UZ" },
  { code: "VES", name: "Venezuelan Bolívar", regions: "VE" },
  { code: "VND", name: "Vietnamese Dong", regions: "VN" },
  { code: "VUV", name: "Vanuatu Vatu", regions: "VU" },
  { code: "WST", name: "Samoan Tala", regions: "WS" },
  { code: "XAF", name: "Central African CFA Franc", regions: "CM CF CG GA GQ TD" },
  { code: "XCD", name: "East Caribbean Dollar", regions: "AG AI DM GD KN LC MS VC" },
  { code: "XCG", name: "Caribbean Guilder", regions: "CW SX" },
  { code: "XOF", name: "West African CFA Franc", regions: "BF BJ CI GW ML NE SN TG" },
  { code: "XPF", name: "CFP Franc", regions: "NC PF WF" },
  { code: "YER", name: "Yemeni Rial", regions: "YE" },
  { code: "ZAR", name: "South African Rand", regions: "ZA" },
  { code: "ZMW", name: "Zambian Kwacha", regions: "ZM" },
  { code: "ZWG", name: "Zimbabwe Gold", regions: "ZW" },
];

/**
 * Best-effort currency guess from the browser locale, so a first-time visitor
 * usually doesn't have to touch the selector at all.
 */
export function detectCurrency(): string {
  if (typeof navigator === "undefined") return "USD";
  return currencyFor(navigator.language);
}

export function currencyFor(locale: string): string {
  try {
    const region = new Intl.Locale(locale).maximize().region;
    const match = CURRENCIES.find((c) => region && c.regions?.split(" ").includes(region));
    return match?.code ?? "USD";
  } catch {
    return "USD"; // Not a locale the browser understands.
  }
}

/** What to show beside an amount being typed: "$", "€", or the code. */
export function currencySymbol(code: string): string {
  try {
    const parts = new Intl.NumberFormat("en", {
      style: "currency",
      currency: code,
      currencyDisplay: "narrowSymbol",
    }).formatToParts(0);
    return parts.find((part) => part.type === "currency")?.value ?? code;
  } catch {
    return code;
  }
}

/** "$1,200.00", or "CHF 1,200.00" for a symbol made of letters. */
export function withSymbol(amount: string, code: string): string {
  const symbol = currencySymbol(code);
  return /[a-z]$/i.test(symbol) ? `${symbol} ${amount}` : `${symbol}${amount}`;
}
