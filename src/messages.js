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
  "Sign-in expired": "உள்நுழைவு காலாவதியானது",
};
// An entry waits in review for one of these reasons until the owner enters it with the right name.
export const nameReasons = [
  "Choose a driver from the staff list",
  "Choose a worker from the list",
  "Choose a supplier from the list",
];
export const say = (message, ta) => (ta && tamil[message]) || message;
