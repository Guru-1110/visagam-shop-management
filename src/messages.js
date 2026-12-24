// Tamil for messages that the server, the ledger rules or the store write in English.
const tamil = {
  "Waiting for the connection to the shop": "கடை இணைப்பிற்காகக் காத்திருக்கிறது",
  "Sign-in expired": "உள்நுழைவு காலாவதியானது",
};
export const say = (message, ta) => (ta && tamil[message]) || message;
