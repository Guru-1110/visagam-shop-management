// Every message that the server, the ledger rules or the store write, in simple English and Tamil.
// The first words are the ones the code uses: phones and the server compare some of them, so they
// never change. A single text is the Tamil, when the English is already simple.
const noAnswer = [
  "The internet or the shop server is not answering. Try again",
  "இணையம் அல்லது கடை சர்வர் பதிலளிக்கவில்லை. மீண்டும் முயற்சிக்கவும்",
];
const messages = {
  "Waiting for the connection to the shop": "கடை இணைப்பிற்காகக் காத்திருக்கிறது",
  "Choose a driver from the staff list": "ஊழியர் பட்டியலில் இருந்து ஓட்டுநரைத் தேர்ந்தெடுக்கவும்",
  "Choose a worker from the list": "பட்டியலில் இருந்து பணியாளரைத் தேர்ந்தெடுக்கவும்",
  "Choose a supplier from the list": "பட்டியலில் இருந்து வழங்குநரைத் தேர்ந்தெடுக்கவும்",
  "Only the owner can add a supplier": "உரிமையாளர் மட்டுமே புதிய வழங்குநரைச் சேர்க்க முடியும்",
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
  "Payment not verified. Do not deliver yet": "பணம் சரிபார்க்கப்படவில்லை. இன்னும் விநியோகிக்க வேண்டாம்",
  "Enter the payment or choose Pay later": "பெற்ற பணத்தை உள்ளிடவும் அல்லது “பிறகு செலுத்துவார்” தேர்வு செய்யவும்",
  "A phone number is needed to buy on credit": "கடனில் வாங்க தொலைபேசி எண் தேவை",
  "Payment not received. Do not deliver yet": "பணம் வரவில்லை. இன்னும் விநியோகிக்க வேண்டாம்",
  "This payment is already verified": "இந்தப் பணம் ஏற்கெனவே சரிபார்க்கப்பட்டது",
  "This number was used before for a verified payment. Check the bank again": "இந்த எண் ஏற்கெனவே சரிபார்த்த ஒரு பணத்திற்குப் பயன்படுத்தப்பட்டது. வங்கியில் மீண்டும் பார்க்கவும்",
  "Only a UPI or Bank payment that is not verified can be marked as not received": "சரிபார்க்காத யூபிஐ அல்லது வங்கிப் பணத்தை மட்டுமே “வரவில்லை” எனக் குறிக்க முடியும்",
  "Payment exceeds bill": ["The payment is more than the bill", "பெற்ற பணம் பில் தொகையை விட அதிகம்"],
  "Invalid receipt phone": ["The phone number is not correct", "தொலைபேசி எண் சரியாக இல்லை"],
  "Credit requires owner approval": ["The owner must approve this credit", "கடனுக்கு உரிமையாளர் ஒப்புதல் தேவை"],
  "Owner must explain overdue credit": [
    "This customer has late dues. Enter the reason for giving credit",
    "கெடு தாண்டிய அல்லது ஒப்புதல் பெற்ற நிலுவை உள்ளது. கடன் தர காரணத்தை எழுதவும்",
  ],
  "Approve or refuse the waiting bill first": "முதலில் காத்திருக்கும் பில்லை ஏற்கவும் அல்லது மறுக்கவும்",
  "This bill was already decided": "இந்த பில்லுக்கு ஏற்கெனவே முடிவு எடுக்கப்பட்டது",
  "The unpaid amount has changed. Check the bill again": "செலுத்தாத தொகை மாறிவிட்டது. பில்லை மீண்டும் பார்க்கவும்",
  "This bill has no unverified payment": "இந்த பில்லில் சரிபார்க்க வேண்டிய பணம் இல்லை",
  "This money is not kept apart": "இந்தப் பணம் தனியாக வைக்கப்படவில்லை",
  "Days to pay must be 0 to 365": "பணம் செலுத்தும் நாட்கள் 0 முதல் 365 வரை இருக்க வேண்டும்",
  "Close the earlier day first": "முதலில் முந்தைய நாளை முடிக்கவும்",
  "This is not a bill yet. Wait for the owner’s approval": "இது இன்னும் பில் அல்ல. உரிமையாளர் ஒப்புதலுக்குக் காத்திருக்கவும்",
  "Add 1 to 20 items": "1 முதல் 20 பொருட்கள் வரை சேர்க்கவும்",
  "Load reference already billed": ["This load number already has a bill", "இந்த லோடு எண்ணுக்கு ஏற்கெனவே பில் உள்ளது"],
  "Bill reference already used": ["This bill number is already used", "இந்த பில் எண் ஏற்கெனவே பயன்படுத்தப்பட்டது"],
  "Use the owner-approved material rate": [
    "Use the rate set by the owner",
    "உரிமையாளர் நிர்ணயித்த விலையைப் பயன்படுத்தவும்",
  ],
  "Use the registered stock unit": [
    "Use the unit saved for this material",
    "பொருளுக்குப் பதிவு செய்த அலகைப் பயன்படுத்தவும்",
  ],
  "Choose a saved customer": "சேமித்த வாடிக்கையாளரைத் தேர்ந்தெடுக்கவும்",
  "This customer has nothing due": "இந்த வாடிக்கையாளருக்கு நிலுவை எதுவும் இல்லை",
  "This bill is cancelled": "இந்த பில் ரத்து செய்யப்பட்டது",
  "This bill is not cancelled": "இந்த பில் ரத்து செய்யப்படவில்லை",
  "This bill was not opened in WhatsApp before": "இந்த பில் இதற்கு முன் வாட்ஸ்அப்பில் திறக்கப்படவில்லை",
  "This action requires a connection": [
    "This needs the internet. Connect and try again",
    "இதற்கு இணைய இணைப்பு தேவை. இணைத்து மீண்டும் முயற்சிக்கவும்",
  ],
  "This customer is already saved": "இந்த வாடிக்கையாளர் ஏற்கெனவே சேமிக்கப்பட்டுள்ளார்",
  "This name is in the file twice": "இந்தப் பெயர் கோப்பில் இரண்டு முறை உள்ளது",
  "This bill number is already used": "இந்த பில் எண் ஏற்கெனவே பயன்படுத்தப்பட்டது",
  "Enter the amount in rupees, like 12500 or 12500.50": "தொகையை ரூபாயில் எழுதவும். எ.கா. 12500 அல்லது 12500.50",
  "Invalid date": ["The date is not correct", "தேதி சரியாக இல்லை"],
  "Choose a valid option": ["Choose one from the list", "பட்டியலில் இருந்து ஒன்றைத் தேர்ந்தெடுக்கவும்"],
  "Save the file as “CSV UTF-8” and choose it again": "கோப்பை “CSV UTF-8” ஆகச் சேமித்து மீண்டும் தேர்ந்தெடுக்கவும்",
  "The first line must have the headings of the example file": "முதல் வரியில் மாதிரிக் கோப்பின் தலைப்புகள் இருக்க வேண்டும்",
  "The file has no customers": "கோப்பில் வாடிக்கையாளர்கள் இல்லை",
  "Use a file with up to 500 customers": "ஒரு கோப்பில் 500 வாடிக்கையாளர்கள் வரை இருக்கலாம்",
  "Today is already closed. Import the list tomorrow": "இன்றைய கணக்கு முடிந்துவிட்டது. பட்டியலை நாளை சேர்க்கவும்",
  "No due date. Today is used": "கெடு தேதி இல்லை. இன்றைய தேதி பயன்படுத்தப்படும்",
  "Another customer has this phone number": "இந்த எண் வேறு வாடிக்கையாளருக்கும் உள்ளது",
  "Sign-in expired": [
    "Your sign-in has ended. Sign in again",
    "உங்கள் உள்நுழைவு முடிந்துவிட்டது. மீண்டும் உள்நுழையவும்",
  ],
  "Enter a valid non-negative number": [
    "Enter a number. It cannot be less than 0",
    "எண்ணை உள்ளிடவும். அது 0-க்குக் குறைவாக இருக்கக் கூடாது",
  ],
  "Amount must be in paise": [
    "Enter the amount in rupees, like 125 or 125.50",
    "தொகையை ரூபாயில் உள்ளிடவும். எ.கா. 125 அல்லது 125.50",
  ],
  "Amount must be positive": ["Enter an amount more than 0", "0-ஐ விட அதிகமான தொகையை உள்ளிடவும்"],
  "Enter a positive quantity": ["Enter a quantity more than 0", "0-ஐ விட அதிகமான அளவை உள்ளிடவும்"],
  "This action requires another role": [
    "Your sign-in cannot do this. Ask the owner",
    "உங்கள் உள்நுழைவால் இதைச் செய்ய முடியாது. உரிமையாளரிடம் கேட்கவும்",
  ],
  "Wrong shop, user or device": [
    "This entry was made with another sign-in or phone",
    "இந்தப் பதிவு வேறு உள்நுழைவில் அல்லது வேறு போனில் செய்யப்பட்டது",
  ],
  "Event identity already used": [
    "This entry was already saved with other details",
    "இந்தப் பதிவு ஏற்கெனவே வேறு விவரங்களுடன் சேமிக்கப்பட்டது",
  ],
  "Future business day": [
    "The date is in the future. Check the date on this phone",
    "தேதி எதிர்காலத்தில் உள்ளது. இந்தப் போனின் தேதியைச் சரிபார்க்கவும்",
  ],
  "Use a PDF, JPEG or PNG up to 256 KB": [
    "Choose a PDF or a photo (JPEG or PNG) up to 256 KB",
    "256 KB வரையுள்ள PDF அல்லது படத்தை (JPEG, PNG) தேர்ந்தெடுக்கவும்",
  ],
  "Choose a file up to 256 KB": "256 KB வரையுள்ள கோப்பைத் தேர்ந்தெடுக்கவும்",
  "Late entry for a closed or prior day": [
    "This entry is for a day that is already closed",
    "இந்தப் பதிவு ஏற்கெனவே முடிந்த நாளுக்கானது",
  ],
  "Enable this release in shop settings first": [
    "Turn on this part in Shop settings first",
    "முதலில் கடை அமைப்புகளில் இந்தப் பகுதியை இயக்கவும்",
  ],
  "A verified number is required": ["A phone number is needed for messages", "செய்திகளுக்குத் தொலைபேசி எண் தேவை"],
  "Another customer already uses that name": [
    "Another customer already has that name",
    "அந்தப் பெயர் வேறு வாடிக்கையாளருக்கு ஏற்கெனவே உள்ளது",
  ],
  "Opening approvals required": [
    "The owner and the accountant must both sign this opening amount",
    "இந்தத் தொடக்கத் தொகைக்கு உரிமையாளரும் கணக்காளரும் ஒப்புதல் தர வேண்டும்",
  ],
  "Opening already imported": [
    "This opening amount was already entered",
    "இந்தத் தொடக்கத் தொகை ஏற்கெனவே பதிவு செய்யப்பட்டது",
  ],
  "Opening reference conflicts with an earlier import": [
    "This number was already used for another opening amount",
    "இந்த எண் வேறு தொடக்கத் தொகைக்கு ஏற்கெனவே பயன்படுத்தப்பட்டது",
  ],
  "Book already assigned": [
    "This receipt book is already given to someone",
    "இந்த ரசீது புத்தகம் ஏற்கெனவே ஒருவருக்குக் கொடுக்கப்பட்டது",
  ],
  "Invalid slip range (maximum 1000)": [
    "Check the first and last receipt numbers. A book can have up to 1000",
    "முதல், கடைசி ரசீது எண்களைச் சரிபார்க்கவும். ஒரு புத்தகத்தில் 1000 வரை இருக்கலாம்",
  ],
  "Choose a device belonging to the collector": [
    "Choose a phone that belongs to this person",
    "இந்த நபரின் போனைத் தேர்ந்தெடுக்கவும்",
  ],
  "Book belongs to another collector": [
    "This receipt book belongs to another person",
    "இந்த ரசீது புத்தகம் வேறு ஒருவருடையது",
  ],
  "Outside book range": ["This receipt number is not in the book", "இந்த ரசீது எண் புத்தகத்தில் இல்லை"],
  "A reason and unused slip are required": [
    "Enter the reason and a receipt number that is not used",
    "காரணத்தையும் பயன்படுத்தாத ரசீது எண்ணையும் உள்ளிடவும்",
  ],
  "Above available customer credit": [
    "This is above the customer’s credit limit",
    "இது வாடிக்கையாளரின் கடன் வரம்பை விட அதிகம்",
  ],
  "Reconcile the device before releasing the reservation": [
    "Finish the day on that phone first",
    "முதலில் அந்தப் போனில் நாளை முடிக்கவும்",
  ],
  "Customer not found": ["This customer is not in the list", "இந்த வாடிக்கையாளர் பட்டியலில் இல்லை"],
  "Bill already belongs to another customer": [
    "This bill number belongs to another customer",
    "இந்த பில் எண் வேறு வாடிக்கையாளருடையது",
  ],
  "Invoice registration document required": ["Enter the tax invoice number", "வரி இன்வாய்ஸ் எண்ணை உள்ளிடவும்"],
  "Select a JCB": ["Choose a JCB", "ஜேசிபியைத் தேர்ந்தெடுக்கவும்"],
  "Working time must exceed breaks": [
    "The work time must be longer than the breaks",
    "வேலை நேரம் இடைவேளையை விட அதிகமாக இருக்க வேண்டும்",
  ],
  "Insufficient device credit allowance": [
    "The credit kept for this phone is not enough",
    "இந்தப் போனுக்கு ஒதுக்கிய கடன் போதவில்லை",
  ],
  "Insufficient offline credit allowance": [
    "No signal, and the credit kept for this phone is not enough",
    "இணைப்பு இல்லை. இந்தப் போனுக்கு ஒதுக்கிய கடனும் போதவில்லை",
  ],
  "Offline credit requires a reservation": [
    "No signal. Credit can be given when the internet is back",
    "இணைப்பு இல்லை. இணையம் வந்த பிறகு கடன் தரலாம்",
  ],
  "A second person must receive the cash": ["Another person must receive the cash", "பணத்தை வேறு ஒருவர் பெற வேண்டும்"],
  "Handover exceeds cash held": [
    "This is more than the cash this person has",
    "இது இந்த நபரிடம் உள்ள பணத்தை விட அதிகம்",
  ],
  "Count the drawer first": ["Count the cash in the drawer first", "முதலில் பெட்டியில் உள்ள பணத்தை எண்ணவும்"],
  "A fresh physical count is required": [
    "There were new entries after the last count. Count the cash again",
    "கடைசியாக எண்ணிய பிறகு புதிய பதிவுகள் வந்துள்ளன. பணத்தை மீண்டும் எண்ணவும்",
  ],
  "Owner exception needed for missing device or slips": [
    "A phone or a receipt number is missing. The owner must enter the reason",
    "ஒரு போன் அல்லது ரசீது எண் விடுபட்டுள்ளது. உரிமையாளர் காரணத்தை உள்ளிட வேண்டும்",
  ],
  "Explain the cash difference": [
    "The cash does not match. Enter the reason",
    "பணம் பொருந்தவில்லை. காரணத்தை உள்ளிடவும்",
  ],
  "Open review and explanation required": [
    "Choose an entry that waits for review, and enter the reason",
    "ஆய்வுக்குக் காத்திருக்கும் பதிவைத் தேர்ந்தெடுத்து, காரணத்தை உள்ளிடவும்",
  ],
  "Link the replacement entry posted in this open day": [
    "First make the entry again today. Then choose it here",
    "முதலில் அந்தப் பதிவை இன்று மீண்டும் செய்யவும். பிறகு அதை இங்கே தேர்ந்தெடுக்கவும்",
  ],
  "Replacement already linked": [
    "That new entry was already used for another review",
    "அந்தப் புதிய பதிவு வேறு ஆய்வுக்கு ஏற்கெனவே பயன்படுத்தப்பட்டது",
  ],
  "Use a later open day": [
    "Do this on a later day that is still open",
    "இன்னும் முடிக்காத பிந்தைய நாளில் இதைச் செய்யவும்",
  ],
  "Use a separately referenced compensating entry for this transaction": [
    "This cannot be corrected here. Make a new entry for it",
    "இதை இங்கே திருத்த முடியாது. இதற்குப் புதிய பதிவு செய்யவும்",
  ],
  "Only cash already counted in the drawer qualifies": [
    "This is only for cash that was already counted in the drawer",
    "இது ஏற்கெனவே பெட்டியில் எண்ணிய பணத்திற்கு மட்டுமே",
  ],
  "Stock unit cannot change after setup": [
    "The unit of a saved material cannot be changed",
    "சேமித்த பொருளின் அலகை மாற்ற முடியாது",
  ],
  "Insufficient stock": ["There is not enough stock", "போதுமான சரக்கு இல்லை"],
  "Dispatch slip already used": [
    "This delivery slip number is already used",
    "இந்த விநியோகச் சீட்டு எண் ஏற்கெனவே பயன்படுத்தப்பட்டது",
  ],
  "Dispatch exceeds billed load or material differs": [
    "This is more than the bill, or another material",
    "இது பில்லில் உள்ளதை விட அதிகம், அல்லது வேறு பொருள்",
  ],
  "Transport document required": ["Enter the transport document number", "போக்குவரத்து ஆவண எண்ணை உள்ளிடவும்"],
  "Stock is under review": [
    "The owner must check the stock of this material first",
    "முதலில் உரிமையாளர் இந்தப் பொருளின் சரக்கைச் சரிபார்க்க வேண்டும்",
  ],
  "Invalid stock reservation": [
    "The stock kept for this phone does not match this load",
    "இந்தப் போனுக்கு ஒதுக்கிய சரக்கு இந்த லோடுடன் பொருந்தவில்லை",
  ],
  "Offline dispatch needs reserved stock": [
    "No signal. Only stock kept for this phone can be sent",
    "இணைப்பு இல்லை. இந்தப் போனுக்கு ஒதுக்கிய சரக்கை மட்டுமே அனுப்பலாம்",
  ],
  "Insufficient offline stock reservation": [
    "No signal, and the stock kept for this phone is not enough",
    "இணைப்பு இல்லை. இந்தப் போனுக்கு ஒதுக்கிய சரக்கும் போதவில்லை",
  ],
  "Trip unavailable": [
    "This trip is finished, or it is not yours",
    "இந்தப் பயணம் முடிந்துவிட்டது, அல்லது அது உங்களுடையது அல்ல",
  ],
  "Enter receiver or returned slip": [
    "Enter who received it, or the slip number",
    "பெற்றவரின் பெயரை அல்லது சீட்டு எண்ணை உள்ளிடவும்",
  ],
  "Enter observed movement": ["Enter the quantity and what happened", "அளவையும் என்ன நடந்தது என்பதையும் உள்ளிடவும்"],
  "Observed stock discrepancy": [
    "The stock in the godown does not match the app",
    "கிடங்கில் உள்ள சரக்கு செயலியுடன் பொருந்தவில்லை",
  ],
  "Explain the stock change": ["Enter the reason for the stock change", "சரக்கு மாற்றத்தின் காரணத்தை உள்ளிடவும்"],
  "Quantity below active reservations": [
    "Some of this stock is kept for a phone. Enter at least that much",
    "இந்தச் சரக்கில் ஒரு பகுதி ஒரு போனுக்கு ஒதுக்கப்பட்டுள்ளது. குறைந்தது அந்த அளவை உள்ளிடவும்",
  ],
  "Work reference already paid or earned": ["This work was already entered", "இந்த வேலை ஏற்கெனவே பதிவு செய்யப்பட்டது"],
  "Idle day needs a standby agreement": [
    "No pay is agreed with this worker for a day without work",
    "வேலை இல்லாத நாளுக்கு இந்தப் பணியாளருடன் கூலி பேசப்படவில்லை",
  ],
  "Work measurement must match wage basis": [
    "This does not fit how this worker is paid. Choose the other kind of work",
    "இது இந்தப் பணியாளரின் கூலி முறைக்குப் பொருந்தவில்லை. வேறு வகையைத் தேர்ந்தெடுக்கவும்",
  ],
  "Invalid booking dates": ["The last day is before the first day", "கடைசி நாள் முதல் நாளுக்கு முன் உள்ளது"],
  "Booking belongs to another vehicle": ["This booking is for another vehicle", "இந்த முன்பதிவு வேறு வாகனத்திற்கானது"],
  "Vehicle already booked": [
    "This vehicle is already booked on these days",
    "இந்த நாட்களில் இந்த வாகனம் ஏற்கெனவே முன்பதிவு செய்யப்பட்டுள்ளது",
  ],
  "Only failed messages can be retried": [
    "Only a message that was not sent can be sent again",
    "அனுப்பப்படாத செய்தியை மட்டுமே மீண்டும் அனுப்ப முடியும்",
  ],
  "Refund requires unapplied funds and reason": [
    "Enter the reason. Only money that is not used for a bill can be given back",
    "காரணத்தை உள்ளிடவும். பில்லுக்குப் பயன்படுத்தாத பணத்தை மட்டுமே திருப்பித் தர முடியும்",
  ],
  "Explain a write-off within the balance": [
    "Enter the reason, and an amount that is not more than the balance",
    "காரணத்தையும், நிலுவையை விட அதிகம் இல்லாத தொகையையும் உள்ளிடவும்",
  ],
  "Customer collection has not been assigned to this driver": [
    "The owner has not given you this customer to collect from",
    "இந்த வாடிக்கையாளரிடம் பணம் வாங்க உரிமையாளர் உங்களை நியமிக்கவில்லை",
  ],
  "Use your assigned receipt book": ["Use your own receipt book", "உங்கள் ரசீது புத்தகத்தைப் பயன்படுத்தவும்"],
  "Choose the receipt book assigned to this device": [
    "Choose the receipt book of this phone",
    "இந்தப் போனின் ரசீது புத்தகத்தைத் தேர்ந்தெடுக்கவும்",
  ],
  "Choose this device’s receipt book": [
    "Choose the receipt book of this phone",
    "இந்தப் போனின் ரசீது புத்தகத்தைத் தேர்ந்தெடுக்கவும்",
  ],
  "Slip outside assigned book": ["This receipt number is not in your book", "இந்த ரசீது எண் உங்கள் புத்தகத்தில் இல்லை"],
  "Receipt slip already used": ["This receipt number is already used", "இந்த ரசீது எண் ஏற்கெனவே பயன்படுத்தப்பட்டது"],
  "Access denied": [
    "This sign-in or phone is not approved. Ask the owner",
    "இந்த உள்நுழைவுக்கு அல்லது போனுக்கு அனுமதி இல்லை. உரிமையாளரிடம் கேட்கவும்",
  ],
  "Shop membership or device approval required": [
    "This sign-in or phone is not approved. Ask the owner",
    "இந்த உள்நுழைவுக்கு அல்லது போனுக்கு அனுமதி இல்லை. உரிமையாளரிடம் கேட்கவும்",
  ],
  "Authentication service unavailable": noAnswer,
  "Server unavailable; retry sync": noAnswer,
  "Invalid entry or unsupported SMS request": [
    "This entry cannot be saved here",
    "இந்தப் பதிவை இங்கே சேமிக்க முடியாது",
  ],
  "One active deputy allowed": [
    "Only one deputy can be active",
    "ஒரு துணைப் பொறுப்பாளர் மட்டுமே செயலில் இருக்க முடியும்",
  ],
  "The demo has no server": ["This does not work in the demo", "இது மாதிரிச் செயலியில் வேலை செய்யாது"],
  "Check the assigned receipt book and unused slip number": [
    "Check the receipt book and the receipt number",
    "ரசீது புத்தகத்தையும் ரசீது எண்ணையும் சரிபார்க்கவும்",
  ],
  "Open an authorised workspace first": ["Sign in first", "முதலில் உள்நுழையவும்"],
  "Assign a receipt book with unused numbers first": [
    "There are no free receipt numbers. The owner must give a new receipt book first",
    "ரசீது எண்கள் மீதம் இல்லை. முதலில் உரிமையாளர் புதிய ரசீது புத்தகம் தர வேண்டும்",
  ],
  "Connect once to activate this receipt book": [
    "Connect to the internet once, to start this receipt book",
    "இந்த ரசீது புத்தகத்தைத் தொடங்க ஒருமுறை இணையத்துடன் இணைக்கவும்",
  ],
  "Resolve rejected device entries before signing off": [
    "Some entries on this phone were not accepted. Send them to the owner first",
    "இந்தப் போனில் சில பதிவுகள் ஏற்கப்படவில்லை. முதலில் அவற்றை உரிமையாளருக்கு அனுப்பவும்",
  ],
  "Select a rejected entry": ["Choose an entry that was not accepted", "ஏற்கப்படாத பதிவைத் தேர்ந்தெடுக்கவும்"],
  "No ledger records received": [
    "The shop server sent no records. Try again",
    "கடை சர்வர் பதிவுகளை அனுப்பவில்லை. மீண்டும் முயற்சிக்கவும்",
  ],
  "The backup could not be checked. Try again": "நகலைச் சரிபார்க்க முடியவில்லை. மீண்டும் முயற்சிக்கவும்",
  "Enter the customer’s name": "வாடிக்கையாளர் பெயரை உள்ளிடவும்",
  "Select a JSON file up to 1 MB": ["Choose a .json file up to 1 MB", "1 MB வரையுள்ள .json கோப்பைத் தேர்ந்தெடுக்கவும்"],
  "This is not a .json file, or it is damaged": "இது .json கோப்பு அல்ல, அல்லது கோப்பு சேதமடைந்துள்ளது",
  "Use 1–500 opening rows": ["The file must have 1 to 500 rows", "கோப்பில் 1 முதல் 500 வரிகள் இருக்க வேண்டும்"],
  "Each row needs a unique reference and both sign-offs": [
    "Each row needs its own number and both signatures",
    "ஒவ்வொரு வரிக்கும் தனி எண்ணும் இரண்டு கையொப்பங்களும் தேவை",
  ],
  "Row needs review": ["The owner must check this row", "இந்த வரியை உரிமையாளர் சரிபார்க்க வேண்டும்"],
  "Invalid login credentials": ["The email or password is wrong", "மின்னஞ்சல் அல்லது கடவுச்சொல் தவறு"],
  "Email not confirmed": [
    "This email is not confirmed yet. Ask the owner",
    "இந்த மின்னஞ்சல் இன்னும் உறுதி செய்யப்படவில்லை. உரிமையாளரிடம் கேட்கவும்",
  ],
};
// The names that can be wrong in "… is invalid".
export const labelsInMessages = {
  Reference: ["number", "எண்"],
  Name: ["name", "பெயர்"],
  "Bill number": ["bill number", "பில் எண்"],
  "Customer name": ["customer’s name", "வாடிக்கையாளர் பெயர்"],
  "Supplier name": ["supplier’s name", "வழங்குநர் பெயர்"],
  "Driver name": ["driver’s name", "ஓட்டுநர் பெயர்"],
};
// An entry waits in review for one of these reasons until the owner enters it with the right name.
export const nameReasons = [
  "Choose a driver from the staff list",
  "Choose a worker from the list",
  "Choose a supplier from the list",
];
function translated(message) {
  const known = messages[message];
  if (known) return Array.isArray(known) ? known : [message, known];
  // A problem in a list starts with the row it is in.
  const [, row, rest] = /^Row (\d+): (.*)$/s.exec(message) || [];
  if (row) {
    const [en, ta] = translated(rest) || [rest, rest];
    return ["Row " + row + ": " + en, "வரி " + row + ": " + ta];
  }
  const label = labelsInMessages[/^(.*) is invalid$/.exec(message)?.[1]];
  if (label)
    return [
      "Check the " + label[0] + ". It is empty, too long, or has / or \\ in it",
      label[1] + " சரியாக இல்லை. அது காலியாக, மிக நீளமாக, அல்லது / அல்லது \\ உடன் உள்ளது",
    ];
  const [, missing] = /^Unknown \w+ reference: (.*)$/s.exec(message) || [];
  if (missing)
    return [
      "Not found: " + missing + ". Choose it from the list",
      "கிடைக்கவில்லை: " + missing + ". பட்டியலில் இருந்து தேர்ந்தெடுக்கவும்",
    ];
}
// A known message in the chosen language. What a person typed is not changed.
export const say = (message, ta) => translated(message)?.[ta ? 1 : 0] ?? message;
// A message that is already in the language of the person.
export const told = (message) => Object.assign(Error(message), { told: true });
// For anything that went wrong. An error nobody expected still tells what to do, and keeps the
// detail in brackets for the person who repairs it.
export function sayError(error, ta) {
  const message = typeof error === "string" ? error : error?.message || "";
  if (error?.told || !message || /[\u0B80-\u0BFF]/.test(message)) return message;
  const common =
    translated(message) ||
    (/fetch|network|edge function|load failed|timed? ?out/i.test(message) && noAnswer) ||
    (/rate limit|too many/i.test(message) && [
      "Too many tries. Wait a few minutes and try again",
      "பல முறை முயற்சித்துவிட்டீர்கள். சில நிமிடங்கள் கழித்து முயற்சிக்கவும்",
    ]) ||
    (/quota/i.test(message + error?.name) && [
      "This phone is full. Delete some photos or videos and try again",
      "இந்தப் போனில் இடம் இல்லை. சில படங்கள் அல்லது வீடியோக்களை நீக்கி மீண்டும் முயற்சிக்கவும்",
    ]) || [
      `Something went wrong. Try again. (${message})`,
      `ஏதோ தவறு ஏற்பட்டது. மீண்டும் முயற்சிக்கவும். (${message})`,
    ];
  return common[ta ? 1 : 0];
}
