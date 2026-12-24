// Tamil for messages that the server, the ledger rules or the store write in English.
const tamil = {
  "Waiting for the connection to the shop": "கடை இணைப்பிற்காகக் காத்திருக்கிறது",
  "Choose a driver from the staff list": "ஊழியர் பட்டியலில் இருந்து ஓட்டுநரைத் தேர்ந்தெடுக்கவும்",
  "Choose a worker from the list": "பட்டியலில் இருந்து பணியாளரைத் தேர்ந்தெடுக்கவும்",
  "Choose a supplier from the list": "பட்டியலில் இருந்து வழங்குநரைத் தேர்ந்தெடுக்கவும்",
  "Only the owner can add a supplier": "உரிமையாளர் மட்டுமே புதிய வழங்குநரைச் சேர்க்க முடியும்",
  "Driver name is invalid": "ஓட்டுநர் பெயர் சரியாக இல்லை",
  "Supplier name is invalid": "வழங்குநர் பெயர் சரியாக இல்லை",
  "Name is invalid": "பெயர் சரியாக இல்லை",
  "That name is already in use": "அந்தப் பெயர் ஏற்கெனவே பயன்பாட்டில் உள்ளது",
  "Enter the reason": "காரணத்தை உள்ளிடவும்",
  "This bill is already cancelled": "இந்த பில் ஏற்கெனவே ரத்து செய்யப்பட்டது",
  "Record the returned stock against this bill’s load first": "முதலில் திரும்பிய சரக்கை இந்த பில்லின் லோடுக்குப் பதிவு செய்யவும்",
  "This bill was cancelled. Use a new bill number": "இந்த பில் ரத்து செய்யப்பட்டது. புதிய பில் எண்ணைப் பயன்படுத்தவும்",
  "The bill for this load was cancelled": "இந்த லோடின் பில் ரத்து செய்யப்பட்டது",
  "This load carried another material": "இந்த லோடில் வேறு பொருள் இருந்தது",
  "This is more than was sent for the load": "இது லோடில் அனுப்பியதை விட அதிகம்",
  "This receipt is already reversed": "இந்த ரசீது ஏற்கெனவே ரத்து செய்யப்பட்டது",
  "This receipt was reversed": "இந்த ரசீது ரத்து செய்யப்பட்டது",
  "A receipt that was refunded cannot be reversed": "பணம் திருப்பிக் கொடுத்த ரசீதை ரத்து செய்ய முடியாது",
  "This does not match the difference recorded at the day close": "இது நாள் முடிவில் பதிவான வித்தியாசத்துடன் பொருந்தவில்லை",
  "Fresh sample data is ready. Earlier demo entries were cleared.": "புதிய மாதிரித் தரவு தயார். முந்தைய மாதிரிப் பதிவுகள் நீக்கப்பட்டன.",
  "Sign-in expired": "உள்நுழைவு காலாவதியானது",
};
// An entry waits in review for one of these reasons until the owner enters it with the right name.
export const nameReasons = [
  "Choose a driver from the staff list",
  "Choose a worker from the list",
  "Choose a supplier from the list",
];
export const say = (message, ta) => (ta && tamil[message]) || message;
