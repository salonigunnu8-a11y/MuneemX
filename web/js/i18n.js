/* =========================================================
   MuneemX — English / हिन्दी
   Screens are written in English. When Hindi is on, every piece of UI text
   on the page is swapped for its Hindi version as it appears (labels,
   buttons, placeholders, toasts). Brand names, product names, numbers and
   shop data are left untouched. Add a line to HI to translate more text.
   ========================================================= */
'use strict';
const LANG = { cur: (() => { try { return localStorage.getItem('mx_lang') || 'en'; } catch (e) { return 'en'; } })() };

const HI = {
  // ---- navigation & shell ----
  'Dashboard': 'डैशबोर्ड', 'Scan & Sell': 'स्कैन करके बेचें', 'Bills': 'बिल', 'Inventory': 'स्टॉक', 'Expenses': 'खर्च',
  'Staff & Salary': 'स्टाफ़ और वेतन', 'Reports': 'रिपोर्ट', 'Settings': 'सेटिंग्स', 'Sign out': 'लॉग आउट', 'Clients': 'क्लाइंट',
  'Growth roadmap': 'विकास योजना', 'Powered by': 'संचालित', 'Powered by MuneemX': 'MuneemX द्वारा संचालित', 'Platform console': 'प्लेटफ़ॉर्म कंसोल',
  'Live': 'लाइव', 'Live demo on': 'लाइव डेमो चालू', 'Live demo off': 'लाइव डेमो बंद', 'Generates demo sales every few seconds': 'हर कुछ सेकंड में डेमो बिक्री बनाता है',
  'Exit workspace': 'वर्कस्पेस से बाहर', 'owner': 'मालिक', 'manager': 'मैनेजर', 'salesman': 'सेल्समैन', 'superadmin': 'सुपर एडमिन',
  'Demo mode — sample data in this browser. Connect Supabase to go live.': 'डेमो मोड — नमूना डेटा इसी ब्राउज़र में है। लाइव करने के लिए Supabase जोड़ें।',
  'Demo mode · data stays in this browser': 'डेमो मोड · डेटा इसी ब्राउज़र में रहता है',
  'Light': 'लाइट', 'Dark': 'डार्क', 'Light mode': 'लाइट मोड', 'Dark mode': 'डार्क मोड', 'Language': 'भाषा',
  'Barcode scanner test': 'बारकोड स्कैनर जाँच', 'Click here, then scan': 'यहाँ क्लिक करें, फिर स्कैन करें',
  'Click the box and scan any bottle. It shows what your USB / Bluetooth scanner sends and whether it is set up correctly.': 'बॉक्स पर क्लिक करके कोई भी बोतल स्कैन करें। यह दिखाएगा कि आपका USB / Bluetooth स्कैनर क्या भेज रहा है और सही सेट है या नहीं।',
  'Received': 'मिला', 'characters': 'अक्षर', 'Scanner detected': 'स्कैनर पहचाना गया', 'Typed slowly — looks like a keyboard, not a scanner': 'धीरे टाइप हुआ — स्कैनर नहीं, कीबोर्ड लगता है',
  'Ends with Enter — perfect': 'अंत में Enter — बिल्कुल सही', 'No Enter at the end — still works, but set the scanner suffix to Enter (CR) for speed': 'अंत में Enter नहीं — फिर भी चलेगा, पर तेज़ी के लिए स्कैनर का suffix Enter (CR) सेट करें',
  'Not in your database yet — link it in Inventory → Link barcodes': 'अभी डेटाबेस में नहीं — स्टॉक → बारकोड जोड़ें में जोड़ें',
  // ---- discount, customer, udhar, WhatsApp ----
  'Mobile': 'मोबाइल', 'Udhar': 'उधार', 'Udhar (Credit)': 'उधार (क्रेडिट)', 'Discount': 'छूट', '(optional)': '(वैकल्पिक)', 'off': 'छूट', 'Customer': 'ग्राहक', 'Hide': 'छिपाएँ',
  'Required for Udhar': 'उधार के लिए ज़रूरी', 'Add customer name & mobile': 'ग्राहक का नाम और मोबाइल जोड़ें', 'Customer name': 'ग्राहक का नाम', 'Mobile number': 'मोबाइल नंबर',
  "Full bill amount goes to the customer's udhar (credit). It shows under Udhar until it is paid.": 'पूरी बिल राशि ग्राहक के उधार में जाएगी। भुगतान होने तक यह उधार में दिखेगी।',
  'Lock as Udhar': 'उधार में लॉक करें', 'Confirm & lock bill': 'कन्फ़र्म करें और बिल लॉक करें', 'Discount must be less than the bill total': 'छूट बिल कुल से कम होनी चाहिए',
  'Cash received is less than the total': 'मिला नकद कुल से कम है', 'Tick “Payment received on phone”': '“फ़ोन पर भुगतान मिल गया” पर टिक करें',
  'Udhar needs the customer name and a 10-digit mobile number': 'उधार के लिए ग्राहक का नाम और 10 अंकों का मोबाइल नंबर ज़रूरी है',
  'WhatsApp bill': 'WhatsApp पर बिल', 'Enter a 10-digit mobile number': '10 अंकों का मोबाइल नंबर डालें', 'Subtotal': 'उप-कुल',
  'Udhar pending': 'बाकी उधार', 'Udhar (credit) pending': 'बाकी उधार (क्रेडिट)', 'customers': 'ग्राहक', 'Udhar given this month': 'इस महीने दिया उधार', 'Collected this month': 'इस महीने वसूला',
  'Oldest unpaid bill': 'सबसे पुराना बकाया बिल', 'days': 'दिन', 'Customers': 'ग्राहक', 'Search name or mobile': 'नाम या मोबाइल खोजें', 'Pending': 'बाकी', 'All': 'सभी',
  'Last bill': 'आख़िरी बिल', 'Paid': 'चुकाया', 'Due': 'बाकी', 'Settled': 'चुकता', 'Receive': 'पैसे लें', 'Reminder': 'रिमाइंडर', 'No udhar yet': 'अभी कोई उधार नहीं',
  'Recent udhar payments': 'हाल में मिला उधार', 'Receive udhar': 'उधार वसूलें', 'Received at shop': 'किस दुकान पर मिला', 'optional': 'वैकल्पिक', 'Save payment': 'भुगतान सेव करें',
  'Payment saved': 'भुगतान सेव हुआ', 'received': 'मिला', 'Send receipt on WhatsApp': 'WhatsApp पर रसीद भेजें', 'Amount must be between ₹1 and the due amount': 'राशि ₹1 और बाकी उधार के बीच होनी चाहिए',
  'Udhar given today': 'आज दिया उधार', 'Collected today': 'आज वसूला', 'Open Udhar →': 'उधार खोलें →', 'Discounts given': 'दी गई छूट',
  'Udhar given (not in drawer)': 'दिया उधार (दराज़ में नहीं)', 'Udhar collected in cash': 'नकद में वसूला उधार', 'Udhar collected by UPI': 'UPI से वसूला उधार',
  'Udhar bill': 'उधार बिल', 'Udhar received': 'उधार मिला', 'Udhar reminder sent': 'उधार रिमाइंडर भेजा', 'Discount given': 'छूट दी',
  'Edit': 'बदलें', 'Edit product': 'प्रोडक्ट बदलें', 'Product photo': 'प्रोडक्ट फ़ोटो', 'Add photo': 'फ़ोटो जोड़ें', 'Change photo': 'फ़ोटो बदलें', 'Save changes': 'बदलाव सेव करें',
  'Hide this product (stop selling it)': 'यह प्रोडक्ट छिपाएँ (बिक्री बंद करें)', 'Hidden': 'छिपा हुआ', 'Edited': 'बदला गया', 'Product updated': 'प्रोडक्ट अपडेट हुआ', 'Product edited': 'प्रोडक्ट बदला',
  'MuneemX master product: you can change the MRP, cost and photo for your shops. Name, pack and barcode stay as in the master list.': 'MuneemX मास्टर प्रोडक्ट: आप अपनी दुकानों के लिए MRP, लागत और फ़ोटो बदल सकते हैं। नाम, पैक और बारकोड मास्टर सूची जैसे ही रहेंगे।',
  'New MRP applies to bills from now on. Old bills keep the price they were sold at.': 'नया MRP अब से बनने वाले बिलों पर लागू होगा। पुराने बिल अपने दाम पर रहेंगे।',
  'Brand and barcode are required.': 'ब्रांड और बारकोड ज़रूरी हैं।', 'Enter a valid MRP and cost.': 'सही MRP और लागत डालें।', 'Could not read that image': 'यह फ़ोटो पढ़ी नहीं जा सकी',
  // ---- sign-in ----
  'Sign in': 'लॉगिन करें', "Who's signing in?": 'कौन लॉगिन कर रहा है?', 'Workspace': 'वर्कस्पेस', 'PIN': 'पिन', 'Every demo PIN is': 'हर डेमो पिन है',
  'Every bottle scanned. Every rupee accounted.': 'हर बोतल स्कैन। हर रुपये का हिसाब।', 'Run every liquor shop on one platform.': 'हर शराब दुकान एक ही प्लेटफ़ॉर्म पर चलाएँ।',
  'Scan-locked billing, live sales by the minute, stock, expenses and staff salary in one place.': 'स्कैन-लॉक बिलिंग, मिनट-दर-मिनट लाइव बिक्री, स्टॉक, खर्च और स्टाफ़ वेतन — सब एक जगह।',
  'Scan-locked sales': 'स्कैन-लॉक बिक्री', 'Only products matched in the database can be billed.': 'सिर्फ़ डेटाबेस से मैच हुए प्रोडक्ट का ही बिल बनता है।',
  'AI label scan': 'AI लेबल स्कैन', 'Photo of a bottle → matched to your catalog.': 'बोतल की फ़ोटो → आपके कैटलॉग से मैच।',
  'Live per-minute sales': 'मिनट-दर-मिनट लाइव बिक्री', 'Cash vs UPI, per shop, per salesman.': 'कैश बनाम UPI, दुकान-वार, सेल्समैन-वार।',
  'Tamper-evident bills': 'छेड़छाड़-रोधी बिल', 'Each bill is chained to the previous one.': 'हर बिल पिछले बिल से जुड़ा है।',
  'Owner / Contractor': 'मालिक / ठेकेदार', 'Shop manager': 'शॉप मैनेजर', 'Salesman': 'सेल्समैन', 'MuneemX platform': 'MuneemX प्लेटफ़ॉर्म',
  'MuneemX Platform (super admin)': 'MuneemX प्लेटफ़ॉर्म (सुपर एडमिन)', 'Liquor Retail OS': 'शराब रिटेल सिस्टम',
  'Staff PIN': 'स्टाफ़ पिन', 'Owner / Admin': 'मालिक / एडमिन', 'New business': 'नया व्यवसाय', 'Counter sign-in': 'काउंटर लॉगिन',
  'Salesmen and managers sign in with their username and PIN.': 'सेल्समैन और मैनेजर अपने यूज़रनेम और पिन से लॉगिन करते हैं।',
  'Workspace code': 'वर्कस्पेस कोड', 'Username': 'यूज़रनेम', 'Owner sign-in': 'मालिक लॉगिन', 'Owners and the MuneemX platform admin sign in with e-mail.': 'मालिक और MuneemX एडमिन ई-मेल से लॉगिन करते हैं।',
  'E-mail': 'ई-मेल', 'Password': 'पासवर्ड', 'Password (min 6)': 'पासवर्ड (कम से कम 6)', 'Create a business account': 'व्यवसाय खाता बनाएँ',
  "Start your own MuneemX workspace. You'll set up your shop next.": 'अपना MuneemX वर्कस्पेस शुरू करें। अगले चरण में दुकान सेट करेंगे।', 'Create account': 'खाता बनाएँ',
  'Wrong workspace, username or PIN': 'वर्कस्पेस, यूज़रनेम या पिन गलत है', 'Wrong e-mail or password': 'ई-मेल या पासवर्ड गलत है', 'Wrong PIN. Demo PIN is 1234.': 'गलत पिन। डेमो पिन 1234 है।',
  'Set up your workspace': 'अपना वर्कस्पेस सेट करें', 'Set up your business': 'अपना व्यवसाय सेट करें', 'Your name': 'आपका नाम', 'Your username': 'आपका यूज़रनेम',
  'Approval PIN (4–6 digits)': 'मंज़ूरी पिन (4–6 अंक)', 'The approval PIN is what you type when approving overrides, voids and salary payments.': 'मंज़ूरी पिन override, बिल रद्द और वेतन भुगतान मंज़ूर करते समय डाला जाता है।',
  // ---- common ----
  'Cancel': 'रद्द करें', 'Close': 'बंद करें', 'Done': 'हो गया', 'Continue': 'आगे बढ़ें', 'Save': 'सेव करें', 'Add': 'जोड़ें', 'Remove': 'हटाएँ', 'View': 'देखें', 'Print': 'प्रिंट',
  'Reset': 'रीसेट', 'Approve': 'मंज़ूर करें', 'Change': 'बदलें', 'Search': 'खोजें', 'Name': 'नाम', 'Phone': 'फ़ोन', 'Role': 'रोल', 'Shop': 'दुकान', 'Shops': 'दुकानें',
  'Date': 'तारीख़', 'Time': 'समय', 'When': 'कब', 'Who': 'कौन', 'Action': 'काम', 'Detail': 'विवरण', 'Note': 'नोट', 'Amount': 'राशि', 'Amount ₹': 'राशि ₹', 'Total': 'कुल',
  'Product': 'प्रोडक्ट', 'Pack': 'पैक', 'Barcode': 'बारकोड', 'MRP': 'MRP', 'MRP ₹': 'MRP ₹', 'Cost': 'लागत', 'Cost ₹': 'लागत ₹', 'Stock': 'स्टॉक', 'Value': 'मूल्य', 'Units': 'यूनिट',
  'Category': 'श्रेणी', 'Brand': 'ब्रांड', 'Variant': 'वैरिएंट', 'Size (ml)': 'साइज़ (ml)', 'Source': 'स्रोत', 'Status': 'स्थिति', 'Type': 'प्रकार', 'Plan': 'प्लान', 'City': 'शहर',
  'Reason': 'कारण', 'Mode': 'तरीका', 'Payment': 'भुगतान', 'Items': 'आइटम', 'Bill': 'बिल', 'Sales': 'बिक्री', 'Margin': 'मार्जिन', 'Net': 'शुद्ध', 'Code': 'कोड', 'Licence': 'लाइसेंस',
  'OK': 'ठीक', 'Low': 'कम', 'Out': 'ख़त्म', 'locked': 'लॉक', 'Everyone': 'सभी', 'all': 'सभी', 'All bills': 'सभी बिल', 'All categories': 'सभी श्रेणियाँ', 'Today': 'आज', 'Yesterday': 'कल',
  'No match': 'कोई मैच नहीं', 'No bills': 'कोई बिल नहीं', 'Nothing yet': 'अभी कुछ नहीं', 'None': 'कोई नहीं', 'None yet': 'अभी कोई नहीं', 'Something went wrong on this screen:': 'इस स्क्रीन पर गड़बड़ हुई:',
  'Copied to clipboard': 'कॉपी हो गया', 'Copy blocked by the browser': 'ब्राउज़र ने कॉपी रोक दिया', 'Copy CSV': 'CSV कॉपी करें', 'Copy receipt': 'रसीद कॉपी करें',
  // packs & categories
  'Full': 'फुल', 'Half': 'हाफ़', 'Quarter': 'क्वार्टर', 'Pint': 'पिंट', 'Can': 'कैन', 'Bottle': 'बोतल', 'Nip': 'निप',
  'Whisky': 'व्हिस्की', 'Scotch': 'स्कॉच', 'Rum': 'रम', 'Vodka': 'वोडका', 'Brandy': 'ब्रांडी', 'Gin': 'जिन', 'Beer': 'बीयर', 'Wine': 'वाइन',
  'Cash': 'नकद', 'UPI': 'UPI', 'Split': 'स्प्लिट', 'Bank': 'बैंक',
  // ---- dashboard ----
  'Sales today': 'आज की बिक्री', 'vs same time yesterday': 'कल इसी समय की तुलना में', 'Bills · Bottles': 'बिल · बोतलें', 'Cash · UPI': 'नकद · UPI', 'digital': 'डिजिटल',
  'Gross margin − expenses': 'सकल मार्जिन − खर्च', 'Sales by hour': 'घंटे के अनुसार बिक्री', 'Today vs yesterday': 'आज बनाम कल', 'Last 60 minutes': 'पिछले 60 मिनट',
  '₹ per minute': '₹ प्रति मिनट', 'Live bill feed': 'लाइव बिल फ़ीड', 'No bills yet today': 'आज अभी कोई बिल नहीं', 'Top products today': 'आज के टॉप प्रोडक्ट', 'Qty': 'मात्रा',
  'Units by pack': 'पैक के अनुसार यूनिट', 'Control flags today': 'आज के नियंत्रण संकेत', 'Manual-override bills': 'मैनुअल-override बिल', 'Voided bills': 'रद्द बिल',
  'Low / out of stock SKUs': 'कम / ख़त्म स्टॉक वाले प्रोडक्ट', 'Salesman leaderboard': 'सेल्समैन लीडरबोर्ड', 'Shops today': 'आज दुकानें', 'Last 7 days': 'पिछले 7 दिन',
  'Reorder alerts': 'री-ऑर्डर अलर्ट', 'Inventory →': 'स्टॉक →', 'All stocked up': 'सब स्टॉक में है',
  // ---- scan & sell ----
  'Scan product': 'प्रोडक्ट स्कैन करें', 'Scan-lock on': 'स्कैन-लॉक चालू', 'Scan-lock off': 'स्कैन-लॉक बंद', 'Scan or type barcode ⏎': 'बारकोड स्कैन करें या लिखें ⏎',
  'Camera': 'कैमरा', 'Photo': 'फ़ोटो', 'AI scan': 'AI स्कैन', 'Live camera scanner': 'लाइव कैमरा स्कैनर', 'Photo of barcode': 'बारकोड की फ़ोटो',
  'USB / Bluetooth scanners work anywhere on this screen.': 'USB / Bluetooth स्कैनर इस स्क्रीन पर कहीं भी काम करते हैं।',
  'scans live with the phone or webcam. A new bottle barcode is linked to its product once, then it bills every time.': 'फ़ोन या वेबकैम से लाइव स्कैन करता है। नई बोतल का बारकोड एक बार प्रोडक्ट से जोड़ें, फिर हर बार बिल बनेगा।',
  'Quick scan': 'क्विक स्कैन', 'Tap a barcode to simulate a scan': 'स्कैन जैसा करने के लिए बारकोड दबाएँ', 'Top sellers — tap to add': 'सबसे ज़्यादा बिकने वाले — दबाकर जोड़ें', 'Unknown product': 'अनजान प्रोडक्ट',
  'Find without scanning': 'बिना स्कैन खोजें', 'Needs manager PIN': 'मैनेजर पिन चाहिए', 'Search brand, e.g. Royal Stag quarter': 'ब्रांड खोजें, जैसे Royal Stag quarter',
  'Current bill': 'मौजूदा बिल', 'Scan a bottle to start the bill': 'बिल शुरू करने के लिए बोतल स्कैन करें', 'item': 'आइटम', 'items': 'आइटम', 'Prices locked at MRP': 'दाम MRP पर लॉक',
  'Cash received': 'मिला नकद', 'Return change': 'लौटाने वाले पैसे', 'Cash part': 'नकद हिस्सा', 'UPI part:': 'UPI हिस्सा:', 'Customer scans to pay': 'ग्राहक स्कैन करके भुगतान करे',
  'Set the UPI ID in Settings': 'सेटिंग्स में UPI ID डालें', 'UTR / ref no. (optional)': 'UTR / रेफ़ नंबर (वैकल्पिक)', 'Payment received on phone': 'फ़ोन पर भुगतान मिल गया',
  'Clear bill': 'बिल साफ़ करें', 'My bills today:': 'आज मेरे बिल:', 'My sales:': 'मेरी बिक्री:', 'Scanned': 'स्कैन हुआ', 'AI': 'AI', 'Override': 'Override', 'Manual': 'मैनुअल',
  'Sale locked — barcode': 'बिक्री लॉक — बारकोड', 'is not in your product database.': 'आपके प्रोडक्ट डेटाबेस में नहीं है।', 'Link to a product': 'प्रोडक्ट से जोड़ें',
  'Pick a counter': 'काउंटर चुनें', 'Billing happens at one shop. Choose which shop you are selling from.': 'बिलिंग एक दुकान से होती है। चुनें आप किस दुकान से बेच रहे हैं।',
  "Choose the shop counter you're billing from.": 'वह दुकान चुनें जहाँ से बिल बना रहे हैं।', 'Pick shop': 'दुकान चुनें', 'Next customer': 'अगला ग्राहक',
  'Manager approval': 'मैनेजर की मंज़ूरी', 'Approver': 'मंज़ूरी देने वाला', 'Approval PIN': 'मंज़ूरी पिन', 'Wrong PIN': 'गलत पिन',
  'For split, enter a cash part between ₹1 and the bill total.': 'स्प्लिट के लिए ₹1 और बिल कुल के बीच नकद हिस्सा डालें।', 'Stock lock — not enough stock': 'स्टॉक लॉक — स्टॉक पर्याप्त नहीं',
  'Scan-lock is on and overrides are disabled. Scan the product.': 'स्कैन-लॉक चालू है और override बंद है। प्रोडक्ट स्कैन करें।',
  'Reading barcode from photo…': 'फ़ोटो से बारकोड पढ़ रहे हैं…', 'No barcode found in the photo. Try a sharper, closer shot — or use AI scan.': 'फ़ोटो में बारकोड नहीं मिला। पास से साफ़ फ़ोटो लें — या AI स्कैन करें।',
  'AI is reading the label…': 'AI लेबल पढ़ रहा है…', 'Bill voided, stock restored': 'बिल रद्द, स्टॉक वापस जुड़ा',
  // camera & linking
  'Camera scanner': 'कैमरा स्कैनर', 'Point the camera at the barcode. Hold steady, 10–20 cm away.': 'कैमरा बारकोड पर रखें। 10–20 सेमी दूर, स्थिर पकड़ें।', 'Keep scanning': 'स्कैन जारी रखें',
  'Switch camera': 'कैमरा बदलें', 'Loading scanner…': 'स्कैनर लोड हो रहा है…', 'Camera permission was refused. Allow camera access in the browser settings, or use Photo.': 'कैमरा अनुमति नहीं मिली। ब्राउज़र सेटिंग्स में कैमरा अनुमति दें, या फ़ोटो इस्तेमाल करें।',
  'Camera is not available in this browser. Use Photo instead.': 'इस ब्राउज़र में कैमरा उपलब्ध नहीं। फ़ोटो इस्तेमाल करें।', 'Scanner could not start. Use Photo instead.': 'स्कैनर शुरू नहीं हुआ। फ़ोटो इस्तेमाल करें।',
  'Link this barcode': 'यह बारकोड जोड़ें', 'Link barcode': 'बारकोड जोड़ें', 'Linked': 'जुड़ गया',
  'is not in your database yet. Pick the product this bottle is — every future scan of this barcode will bill it.': 'अभी आपके डेटाबेस में नहीं है। यह बोतल कौन-सा प्रोडक्ट है, चुनें — आगे हर स्कैन पर इसी का बिल बनेगा।',
  'Link barcodes': 'बारकोड जोड़ें', 'Teach your real barcodes': 'अपने असली बारकोड सिखाएँ', 'Linked barcodes': 'जुड़े हुए बारकोड', 'No linked barcodes yet — scan a bottle to start': 'अभी कोई बारकोड नहीं जुड़ा — शुरू करने के लिए बोतल स्कैन करें',
  "Bottles from your depot carry the manufacturer's barcode. Scan each new bottle once here and pick its product. After that, Scan & Sell bills it instantly at every shop.": 'डिपो से आई बोतलों पर कंपनी का बारकोड होता है। हर नई बोतल यहाँ एक बार स्कैन करके उसका प्रोडक्ट चुनें। उसके बाद हर दुकान पर तुरंत बिल बनेगा।',
  'This barcode already belongs to another product': 'यह बारकोड पहले से दूसरे प्रोडक्ट का है', 'Manager approval needed': 'मैनेजर की मंज़ूरी चाहिए',
  // receipts & bills
  'Salesman:': 'सेल्समैन:', 'TOTAL': 'कुल', 'Paid:': 'भुगतान:', 'Void bill': 'बिल रद्द करें', 'Business day': 'कारोबारी दिन', 'Flags': 'संकेत', 'Staff': 'स्टाफ़',
  'Manual override': 'मैनुअल override', 'AI scanned': 'AI स्कैन', 'Voided': 'रद्द', 'Verify ledger': 'लेजर जाँचें', 'Ledger integrity': 'लेजर की शुद्धता', 'Chain intact': 'चेन सही है',
  "Each bill's lock code is computed from its contents and the previous bill's code. Editing or deleting any past bill breaks the chain from that point on.": 'हर बिल का लॉक कोड उसकी जानकारी और पिछले बिल के कोड से बनता है। किसी पुराने बिल को बदलने या मिटाने पर वहाँ से चेन टूट जाती है।',
  'The bill stays in the ledger marked VOID and stock goes back. A reason and manager PIN are required.': 'बिल लेजर में VOID लिखा रहता है और स्टॉक वापस जुड़ता है। कारण और मैनेजर पिन ज़रूरी है।',
  'Customer returned sealed bottle': 'ग्राहक ने सील बंद बोतल लौटाई', 'Wrong item scanned': 'गलत आइटम स्कैन हुआ', 'Duplicate bill': 'डुप्लिकेट बिल', 'Payment failed': 'भुगतान फ़ेल', 'Loading older bills…': 'पुराने बिल लोड हो रहे हैं…', 'Loading…': 'लोड हो रहा है…',
  // inventory
  'Stock inward': 'माल आवक', 'Transfer': 'ट्रांसफ़र', 'Physical count': 'भौतिक गिनती', 'Daily register': 'दैनिक रजिस्टर', 'Product catalog': 'प्रोडक्ट कैटलॉग',
  'SKUs': 'प्रोडक्ट (SKU)', 'Units in stock': 'स्टॉक में यूनिट', 'Stock value (cost)': 'स्टॉक मूल्य (लागत)', 'Stock value (MRP)': 'स्टॉक मूल्य (MRP)', 'Search product or barcode': 'प्रोडक्ट या बारकोड खोजें',
  'Receive stock': 'माल प्राप्त करें', 'Supplier / depot': 'सप्लायर / डिपो', 'Invoice / permit no.': 'इनवॉइस / परमिट नं.', 'Add products (scan cases or search)': 'प्रोडक्ट जोड़ें (पेटी स्कैन करें या खोजें)',
  'Scan barcode or search product': 'बारकोड स्कैन करें या प्रोडक्ट खोजें', 'Lines': 'लाइनें', 'Qty (bottles)': 'मात्रा (बोतलें)', 'Receive into stock': 'स्टॉक में जोड़ें', 'Scan or search products to add them': 'प्रोडक्ट जोड़ने के लिए स्कैन करें या खोजें',
  'Recent receipts': 'हाल की आवक', 'Ref': 'रेफ़', 'Supplier': 'सप्लायर', 'Stock received': 'माल प्राप्त हुआ', 'e.g. State Beverages Depot': 'जैसे राज्य बेवरेजेज़ डिपो',
  'Move stock between shops': 'दुकानों के बीच माल भेजें', 'From shop': 'किस दुकान से', 'To shop': 'किस दुकान को', 'Add products': 'प्रोडक्ट जोड़ें', 'Transfer lines': 'ट्रांसफ़र लाइनें', 'Add products to move': 'भेजने के लिए प्रोडक्ट जोड़ें',
  'Pick two different shops': 'दो अलग दुकानें चुनें', 'Physical stock count': 'भौतिक स्टॉक गिनती', 'Count shelves, enter what you see. Differences are posted as adjustments and logged.': 'रैक गिनें, जो दिखे वह डालें। अंतर समायोजन के रूप में दर्ज होकर लॉग होता है।',
  'System': 'सिस्टम', 'Counted': 'गिना गया', 'Variance': 'अंतर', 'Post adjustments': 'समायोजन दर्ज करें', 'Daily stock register': 'दैनिक स्टॉक रजिस्टर',
  'Opening + received − sold = closing, per product': 'शुरुआती + आया − बिका = अंतिम, हर प्रोडक्ट', 'Opening': 'शुरुआती', 'Received': 'आया', 'Sold': 'बिका', 'Closing': 'अंतिम', 'Sales ₹': 'बिक्री ₹',
  'Enroll a product': 'प्रोडक्ट जोड़ें', 'Fill from label photo': 'लेबल फ़ोटो से भरें', 'Barcode from photo': 'फ़ोटो से बारकोड', 'scan or leave blank': 'स्कैन करें या खाली छोड़ें', 'auto 84% of MRP': 'अपने-आप MRP का 84%',
  'Save to database': 'डेटाबेस में सेव करें', 'Once saved, the product can be billed by barcode or AI label scan at every shop in this workspace. Unknown products stay locked out of billing.': 'सेव होने के बाद यह प्रोडक्ट हर दुकान पर बारकोड या AI लेबल स्कैन से बिल हो सकता है। अनजान प्रोडक्ट बिलिंग से लॉक रहते हैं।',
  'Your catalog': 'आपका कैटलॉग', 'Master': 'मास्टर', 'Added': 'जोड़ा गया', 'AI enrolled': 'AI से जोड़ा', 'Brand and MRP are required.': 'ब्रांड और MRP ज़रूरी हैं।', 'That barcode already exists in your database.': 'यह बारकोड पहले से आपके डेटाबेस में है।',
  'Barcode not in catalog': 'बारकोड कैटलॉग में नहीं', 'Reading barcode…': 'बारकोड पढ़ रहे हैं…', 'No barcode found in that photo.': 'उस फ़ोटो में बारकोड नहीं मिला।',
  // expenses
  'Add expense': 'खर्च जोड़ें', 'Paid by': 'भुगतान तरीका', 'e.g. Ice & glasses': 'जैसे बर्फ़ और गिलास', 'Cash expenses are deducted from expected cash at day close.': 'नकद खर्च दिन के हिसाब में अपेक्षित नकद से घटता है।',
  'This month by category': 'इस महीने श्रेणी-वार', 'Expenses this month': 'इस महीने का खर्च', 'Gross margin this month': 'इस महीने का सकल मार्जिन', 'Expense / margin': 'खर्च / मार्जिन',
  'No expenses yet': 'अभी कोई खर्च नहीं', 'Enter an amount': 'राशि डालें', 'Expense added': 'खर्च जुड़ गया',
  'Rent': 'किराया', 'Electricity': 'बिजली', 'Salary': 'वेतन', 'Transport': 'ट्रांसपोर्ट', 'Tea & snacks': 'चाय-नाश्ता', 'Maintenance': 'मरम्मत', 'Security': 'सुरक्षा', 'Licence & fees': 'लाइसेंस व फ़ीस',
  'Breakage': 'टूट-फूट', 'Police/Local': 'पुलिस/स्थानीय', 'Other': 'अन्य',
  // staff
  'Team & payroll': 'टीम और वेतन', 'Attendance': 'हाज़िरी', 'Advances': 'एडवांस', 'Advance': 'एडवांस', 'Team': 'टीम', 'Add staff': 'स्टाफ़ जोड़ें', 'Role · Shop': 'रोल · दुकान',
  'Monthly salary': 'मासिक वेतन', 'Monthly salary ₹': 'मासिक वेतन ₹', 'P / ½ / A': 'हा / ½ / ग़ै', 'Sales (month)': 'बिक्री (महीना)', 'Earned': 'कमाया', 'Commission': 'कमीशन', 'Payable': 'देय',
  'Pay': 'भुगतान करें', 'Paid': 'भुगतान हुआ', 'Commission earned': 'कमाया कमीशन', 'Advances this month': 'इस महीने के एडवांस', 'No staff yet': 'अभी कोई स्टाफ़ नहीं',
  'Tap a day to cycle Present → Half → Absent': 'दिन दबाएँ: हाज़िर → आधा → ग़ैरहाज़िर', 'Give advance': 'एडवांस दें', 'Record advance': 'एडवांस दर्ज करें', "Deducted from this month's payable.": 'इस महीने की देय राशि से कटेगा।',
  'Username (for login)': 'यूज़रनेम (लॉगिन के लिए)', 'Commission % of sales': 'बिक्री पर कमीशन %', 'Add': 'जोड़ें', 'They sign in on the counter with workspace code': 'वे काउंटर पर वर्कस्पेस कोड',
  ', their username and this PIN. Managers also use it as their approval PIN.': ', अपने यूज़रनेम और इस पिन से लॉगिन करते हैं। मैनेजर इसे मंज़ूरी पिन के रूप में भी इस्तेमाल करते हैं।',
  'Name and username are required.': 'नाम और यूज़रनेम ज़रूरी हैं।', 'Salary recorded': 'वेतन दर्ज हुआ', 'Enter amount': 'राशि डालें',
  // reports
  'Day close': 'दिन का हिसाब', 'Monthly P&L': 'मासिक लाभ-हानि', 'Brand performance': 'ब्रांड प्रदर्शन', 'Audit trail': 'ऑडिट ट्रेल', 'Close the day': 'दिन बंद करें',
  'UPI received': 'मिला UPI', 'Cash sales': 'नकद बिक्री', 'Cash expenses paid from counter': 'काउंटर से दिए नकद खर्च', 'Expected cash in drawer': 'दराज़ में अपेक्षित नकद',
  'Cash counted in drawer ₹': 'दराज़ में गिना नकद ₹', 'Cash tallies exactly.': 'नकद बिल्कुल बराबर है।', 'Close day & lock': 'दिन बंद करें और लॉक करें', 'Copy closing summary': 'दिन का सारांश कॉपी करें',
  'Collection by salesman': 'सेल्समैन-वार वसूली', 'Cash to hand over': 'सौंपने वाला नकद', 'Exceptions': 'अपवाद', 'Issue': 'समस्या', 'No exceptions 🎉': 'कोई अपवाद नहीं 🎉', 'Void': 'रद्द', 'Day closed': 'दिन बंद हुआ',
  'Cost of goods sold': 'बिके माल की लागत', 'Salary accrued, not yet paid': 'बकाया वेतन (अभी नहीं दिया)', 'Net profit': 'शुद्ध लाभ', 'Per shop': 'दुकान-वार', 'Expenses': 'खर्च',
  'Brand performance — last 7 days': 'ब्रांड प्रदर्शन — पिछले 7 दिन', 'Pack mix': 'पैक मिश्रण', 'Share': 'हिस्सा', 'No sales yet': 'अभी कोई बिक्री नहीं',
  'Every override, void, stock change and payment': 'हर override, रद्द बिल, स्टॉक बदलाव और भुगतान', 'Shows the latest 300 entries loaded at sign-in. Sign out and in again to refresh.': 'लॉगिन के समय लोड हुई आख़िरी 300 एंट्री। ताज़ा करने के लिए फिर से लॉगिन करें।',
  'Platform Admin': 'प्लेटफ़ॉर्म एडमिन', 'Workspace provisioned': 'वर्कस्पेस बनाया गया', 'Bill voided': 'बिल रद्द', 'Bill with manual override': 'मैनुअल override वाला बिल', 'Unknown barcode scanned': 'अनजान बारकोड स्कैन',
  'Manual add approved': 'मैनुअल जोड़ मंज़ूर', 'Stock transfer': 'स्टॉक ट्रांसफ़र', 'Stock count posted': 'स्टॉक गिनती दर्ज', 'Product enrolled': 'प्रोडक्ट जोड़ा', 'Expense added': 'खर्च जोड़ा',
  'Salary paid': 'वेतन दिया', 'Advance given': 'एडवांस दिया', 'Staff added': 'स्टाफ़ जोड़ा', 'Shop added': 'दुकान जोड़ी', 'Settings updated': 'सेटिंग्स बदलीं', 'Barcode linked': 'बारकोड जोड़ा', 'Barcode unlinked': 'बारकोड हटाया',
  'Wrong approval PIN': 'गलत मंज़ूरी पिन', 'Admin opened workspace': 'एडमिन ने वर्कस्पेस खोला', 'Policy changed': 'नीति बदली', 'Branding updated': 'ब्रांडिंग बदली',
  // settings
  'White-label branding': 'White-label ब्रांडिंग', 'Workspace code:': 'वर्कस्पेस कोड:', 'Business name': 'व्यवसाय का नाम', 'Logo initials': 'लोगो के अक्षर', 'Tagline': 'टैगलाइन', 'Brand colour': 'ब्रांड रंग',
  'Workspace code (staff type this to sign in)': 'वर्कस्पेस कोड (स्टाफ़ लॉगिन में डालता है)', 'Receipt footer': 'रसीद का फ़ुटर', 'Save branding': 'ब्रांडिंग सेव करें', 'Branding saved': 'ब्रांडिंग सेव हुई',
  'Sale-lock policies': 'सेल-लॉक नीतियाँ', 'Require scan to sell': 'बेचने के लिए स्कैन ज़रूरी', 'Only barcode or AI-matched products can be billed': 'सिर्फ़ बारकोड या AI से मैच प्रोडक्ट का बिल बनेगा',
  'Allow manager override': 'मैनेजर override की अनुमति', 'Manual add with manager PIN; flagged on the bill': 'मैनेजर पिन से मैनुअल जोड़; बिल पर चिह्नित', 'Lock price at MRP': 'दाम MRP पर लॉक',
  'Salesmen cannot change prices': 'सेल्समैन दाम नहीं बदल सकते', 'Block sale beyond stock': 'स्टॉक से ज़्यादा बिक्री रोकें', "Prevents billing bottles the system says you don't have": 'जो बोतलें सिस्टम में नहीं, उनका बिल नहीं बनेगा',
  'Age confirmation at checkout': 'बिल पर उम्र की पुष्टि', 'Salesman confirms legal drinking age on every bill': 'सेल्समैन हर बिल पर कानूनी उम्र की पुष्टि करता है', 'Legal drinking age': 'कानूनी उम्र', 'Varies by state': 'राज्य के अनुसार अलग',
  'Shops & UPI': 'दुकानें और UPI', 'UPI ID': 'UPI ID', 'Add shop': 'दुकान जोड़ें', 'Changes save when you leave a field': 'फ़ील्ड छोड़ते ही बदलाव सेव', 'Policy updated': 'नीति अपडेट हुई',
  'Demo tools': 'डेमो टूल', 'Connection': 'कनेक्शन', 'This demo keeps its data in this browser. Reset to regenerate 7 days of realistic sales.': 'यह डेमो डेटा इसी ब्राउज़र में रखता है। 7 दिन की नमूना बिक्री फिर बनाने के लिए रीसेट करें।',
  'Start live sales stream': 'लाइव बिक्री चालू करें', 'Stop live sales stream': 'लाइव बिक्री बंद करें', 'Reset demo data': 'डेमो डेटा रीसेट करें', 'Reset demo data?': 'डेमो डेटा रीसेट करें?',
  'All bills, stock, staff and settings in this browser go back to the starting demo.': 'इस ब्राउज़र के सभी बिल, स्टॉक, स्टाफ़ और सेटिंग्स शुरुआती डेमो पर लौट जाएँगे।',
  'Connected to Supabase. Bills, stock and staff are shared live across every device signed in to this workspace.': 'Supabase से जुड़ा है। बिल, स्टॉक और स्टाफ़ इस वर्कस्पेस के हर डिवाइस पर लाइव साझा होते हैं।',
  // platform
  'Client workspaces': 'क्लाइंट वर्कस्पेस', 'New client': 'नया क्लाइंट', 'Client': 'क्लाइंट', 'Users': 'यूज़र', '7 days': '7 दिन', 'MRR': 'MRR', 'Open workspace': 'वर्कस्पेस खोलें',
  'Shops on platform': 'प्लेटफ़ॉर्म पर दुकानें', 'GMV today': 'आज की कुल बिक्री', 'Plans': 'प्लान', 'Talk to us': 'संपर्क करें', 'No clients yet': 'अभी कोई क्लाइंट नहीं', 'Loading clients…': 'क्लाइंट लोड हो रहे हैं…',
  'New client workspace': 'नया क्लाइंट वर्कस्पेस', 'First shop name': 'पहली दुकान का नाम', 'Owner name': 'मालिक का नाम', 'Owner approval PIN': 'मालिक का मंज़ूरी पिन', 'Owner e-mail (login)': 'मालिक का ई-मेल (लॉगिन)',
  'Owner temporary password': 'मालिक का अस्थायी पासवर्ड', 'Create workspace': 'वर्कस्पेस बनाएँ', 'Individual shop': 'अकेली दुकान', 'Contractor': 'ठेकेदार', 'Bar / wholesale': 'बार / होलसेल',
  'Creates the workspace, first shop, owner login and a copy of the MuneemX master catalog. Stock starts at zero.': 'वर्कस्पेस, पहली दुकान, मालिक का लॉगिन और MuneemX मास्टर कैटलॉग की कॉपी बनती है। स्टॉक शून्य से शुरू।',
  'per shop / month': 'प्रति दुकान / माह', 'per month, up to 5 shops': 'प्रति माह, 5 दुकानों तक', 'custom': 'कस्टम', 'White-label partner': 'White-label पार्टनर',
  // roadmap
  'Compliance moat (hard to copy)': 'नियम-पालन (कॉपी करना मुश्किल)', 'Make owners more money': 'मालिकों की कमाई बढ़ाएँ', 'Revenue lines for MuneemX': 'MuneemX की कमाई के रास्ते', 'Product polish': 'प्रोडक्ट सुधार',
  'ctn': 'कार्टन', 'carton': 'कार्टन', 'Carton': 'कार्टन', 'cartons': 'कार्टन', 'bottles': 'बोतल', 'Bottles': 'बोतलें', 'Per carton': 'प्रति कार्टन', 'Cartons': 'कार्टन', '+ Bottles': '+ बोतलें', 'Total bottles': 'कुल बोतलें', 'Available': 'उपलब्ध', 'This barcode is on': 'यह बारकोड किस पर है', 'One bottle': 'एक बोतल', 'A carton / case': 'एक कार्टन / पेटी', 'Bottles in one carton': 'एक कार्टन में बोतलें', 'Each scan of this carton adds that many bottles.': 'इस कार्टन के हर स्कैन से इतनी बोतलें जुड़ेंगी।', 'Scan cartons or bottles': 'कार्टन या बोतल स्कैन करें', 'Scan carton / bottle barcode or search': 'कार्टन / बोतल बारकोड स्कैन करें या खोजें', 'Instant mode: each scan goes straight into stock': 'इंस्टेंट मोड: हर स्कैन सीधे स्टॉक में जुड़ेगा', 'A carton barcode adds the whole carton. A bottle barcode adds one bottle. Search adds one carton. New carton barcodes are linked once in Inventory → Link barcodes.': 'कार्टन बारकोड पूरा कार्टन जोड़ता है। बोतल बारकोड एक बोतल जोड़ता है। खोज से एक कार्टन जुड़ता है। नए कार्टन बारकोड एक बार इन्वेंटरी → बारकोड लिंक में जोड़ें।', 'Scanned into stock': 'स्टॉक में स्कैन हुआ', 'Scan a carton to add it to stock': 'स्टॉक में जोड़ने के लिए कार्टन स्कैन करें', 'Recent transfers': 'हाल के ट्रांसफ़र', 'Products': 'प्रोडक्ट', 'Transferred': 'ट्रांसफ़र हुआ', 'Stock is taken out of the sending shop and added to the receiving shop in one step. Both shops see it in their Daily register and in Reports → Stock movements.': 'माल भेजने वाली दुकान से घटकर पाने वाली दुकान में एक ही बार में जुड़ जाता है। दोनों दुकानें इसे दैनिक रजिस्टर और रिपोर्ट → स्टॉक मूवमेंट में देखती हैं।', 'Some lines are more than the stock at the sending shop.': 'कुछ लाइनें भेजने वाली दुकान के स्टॉक से ज़्यादा हैं।', 'Transfer in': 'ट्रांसफ़र आया', 'Transfer out': 'ट्रांसफ़र गया', 'Adjust': 'समायोजन', 'Opening + received + transfer in − transfer out ± adjust − sold = closing': 'शुरुआती + प्राप्त + ट्रांसफ़र आया − ट्रांसफ़र गया ± समायोजन − बिका = अंतिम', 'Main store': 'मुख्य स्टोर', 'Main store set': 'मुख्य स्टोर सेट हुआ', 'Owner WhatsApp number (reports are sent here)': 'मालिक का WhatsApp नंबर (रिपोर्ट यहाँ भेजी जाती है)', 'Sales report': 'बिक्री रिपोर्ट', 'Stock movements': 'स्टॉक मूवमेंट', 'This week': 'इस हफ़्ते', 'This month': 'इस महीने', 'Last month': 'पिछला महीना', 'Custom': 'कस्टम', 'All shops': 'सभी दुकानें', 'WhatsApp to owner': 'मालिक को WhatsApp', 'Summary': 'सारांश', 'Day by day': 'दिन-ब-दिन', 'Salesmen': 'सेल्समैन', 'Bottles sold': 'बिकी बोतलें', 'MRP value': 'MRP मूल्य', 'Discounts': 'छूट', 'Net sales': 'शुद्ध बिक्री', 'Udhar given': 'दिया गया उधार', 'Udhar collected': 'उधार वसूली', 'Gross margin': 'सकल मार्जिन', 'Net after expenses': 'खर्च के बाद शुद्ध', 'Stock movement': 'स्टॉक मूवमेंट', 'Transfers': 'ट्रांसफ़र', 'Send report on WhatsApp': 'WhatsApp पर रिपोर्ट भेजें', 'Owner WhatsApp number': 'मालिक का WhatsApp नंबर', 'Download PDF': 'PDF डाउनलोड करें', 'Open WhatsApp': 'WhatsApp खोलें', 'This device cannot attach files to WhatsApp directly. Download the PDF, then send the summary — attach the PDF in the chat if needed.': 'यह डिवाइस सीधे WhatsApp में फ़ाइल नहीं जोड़ सकता। PDF डाउनलोड करें, फिर सारांश भेजें — ज़रूरत हो तो चैट में PDF जोड़ें।', 'Save it in Settings → Owner WhatsApp number to skip this step.': 'यह कदम छोड़ने के लिए सेटिंग → मालिक का WhatsApp नंबर में सेव करें।',
  'View bill': 'बिल देखें', 'More': 'और', 'Home': 'होम', 'Scan': 'स्कैन', 'Stock': 'स्टॉक', 'Roadmap': 'रोडमैप', 'item': 'आइटम', 'items': 'आइटम',
  'in stock at this shop': 'इस दुकान में स्टॉक में', 'top': 'टॉप', 'No stock at this shop yet.': 'इस दुकान में अभी कोई स्टॉक नहीं है।', 'Go to Stock inward': 'माल आवक पर जाएँ', 'Product type': 'प्रोडक्ट का प्रकार', 'Liquor (has barcode)': 'शराब (बारकोड वाली)', 'Desi / no barcode': 'देसी / बिना बारकोड', 'Water, soda, snacks': 'पानी, सोडा, नमकीन', 'Manual code': 'मैनुअल कोड', 'Barcode or manual code': 'बारकोड या मैनुअल कोड', 'Item / brand': 'आइटम / ब्रांड', 'Auto': 'ऑटो', 'Print code labels': 'कोड लेबल प्रिंट करें', 'Print labels': 'लेबल प्रिंट करें', 'How many labels': 'कितने लेबल', 'Label': 'लेबल', 'Desi liquor': 'देसी शराब', 'Water': 'पानी', 'Soda': 'सोडा', 'Soft drink': 'कोल्ड ड्रिंक', 'Snacks': 'नमकीन / स्नैक्स', 'Ice': 'बर्फ़', 'Disposables': 'गिलास / डिस्पोज़ेबल', 'Pouch': 'पाउच', 'Piece': 'पीस', 'Packet': 'पैकेट', 'Size (ml / g, optional)': 'साइज़ (ml / g, वैकल्पिक)', 'Scan barcode or type code ⏎': 'बारकोड स्कैन करें या कोड लिखें ⏎',
  'Find photo (AI)': 'फ़ोटो खोजें (AI)', 'Tap a photo to use it': 'जिस फ़ोटो को लगाना है उस पर टैप करें', 'Photo added': 'फ़ोटो जुड़ गई', 'Enter the brand first.': 'पहले ब्रांड लिखें।', 'No photo found online for this product.': 'इस प्रोडक्ट की फ़ोटो ऑनलाइन नहीं मिली।', 'Photos were found online but none clearly matched this product.': 'ऑनलाइन फ़ोटो मिलीं, पर कोई भी इस प्रोडक्ट से साफ़ मेल नहीं खाई।',
  'Forgot password?': 'पासवर्ड भूल गए?', 'Change password': 'पासवर्ड बदलें', 'Set a new password': 'नया पासवर्ड बनाएँ', 'New password': 'नया पासवर्ड', 'Type it again': 'दोबारा लिखें', 'Save new password': 'नया पासवर्ड सेव करें', 'Password changed': 'पासवर्ड बदल गया', 'Use at least 8 characters.': 'कम से कम 8 अक्षर रखें।', 'The two passwords do not match.': 'दोनों पासवर्ड मेल नहीं खाते।', 'Type your e-mail above, then tap Forgot password.': 'ऊपर अपना ई-मेल लिखें, फिर पासवर्ड भूल गए दबाएँ।', 'If this e-mail has a MuneemX account, a reset link is on its way. Open it on this device.': 'अगर इस ई-मेल पर MuneemX खाता है, तो रीसेट लिंक भेज दिया गया है। इसे इसी डिवाइस पर खोलें।',
  'MuneemX plan': 'MuneemX प्लान', 'Valid till': 'वैध तिथि तक', 'Staff logins': 'स्टाफ़ लॉगिन', 'Payments': 'भुगतान', 'Covers': 'अवधि', 'Active': 'चालू', 'Trial': 'ट्रायल', 'Grace period': 'छूट अवधि', 'Expired': 'समाप्त', 'Cancelled': 'रद्द', 'Business details & branding': 'व्यवसाय विवरण और ब्रांडिंग', 'Logo & colours: Ultra / Max': 'लोगो और रंग: Ultra / Max', 'Shops': 'दुकानें', 'Plan': 'प्लान', 'The app is read-only — no new bills or stock entries.': 'ऐप अभी केवल देखने के लिए है — नए बिल या स्टॉक एंट्री नहीं होंगी।', 'Contact MuneemX to renew.': 'नवीनीकरण के लिए MuneemX से संपर्क करें।', 'Contact MuneemX to continue.': 'जारी रखने के लिए MuneemX से संपर्क करें।', 'Today and yesterday on your plan · upgrade for weekly, monthly and custom ranges': 'आपके प्लान में आज और कल की रिपोर्ट · साप्ताहिक, मासिक और कस्टम रेंज के लिए अपग्रेड करें', 'Team': 'टीम',
  'Stock health': 'स्टॉक हेल्थ', 'Suppliers': 'सप्लायर', 'Customers': 'ग्राहक', 'Out of stock': 'स्टॉक खत्म', 'Running low': 'कम स्टॉक', 'Suggested order': 'सुझाया गया ऑर्डर', 'Dead stock': 'डेड स्टॉक', 'dead stock': 'डेड स्टॉक', 'Slow mover': 'धीमा माल', 'Slow movers': 'धीमा माल', 'Order list': 'ऑर्डर लिस्ट', 'All items': 'सभी आइटम', 'Low': 'कम', 'Reorder': 'फिर मंगाएँ', 'OK': 'ठीक', 'In stock': 'स्टॉक में', 'Sold / day': 'रोज़ बिक्री', 'Days left': 'दिन बचे', 'Status': 'स्थिति', 'Order': 'ऑर्डर', 'Cost': 'लागत', 'Value (cost)': 'कीमत (लागत)', 'Receive this order': 'यह ऑर्डर प्राप्त करें', 'out of stock': 'स्टॉक खत्म', 'running low': 'कम स्टॉक', 'to reorder': 'मंगाने हैं', 'Order list copied to Stock inward — adjust to what arrived, then receive': 'ऑर्डर लिस्ट माल आवक में आ गई — जो माल आया उसके अनुसार बदलें, फिर प्राप्त करें', 'Payable to suppliers': 'सप्लायरों को देय', 'Purchases this month': 'इस महीने की खरीद', 'Paid this month': 'इस महीने भुगतान', 'Add supplier': 'सप्लायर जोड़ें', 'Supplier': 'सप्लायर', 'Purchases': 'खरीद', 'Paid': 'भुगतान', 'Balance due': 'बकाया', 'Last invoice': 'आखिरी बिल', 'Ledger': 'खाता', 'Pay': 'भुगतान करें', 'Settled': 'चुकता', 'Add your depot or distributor, then pick it in Stock inward to keep a supplier ledger.': 'अपना डिपो या डिस्ट्रीब्यूटर जोड़ें, फिर माल आवक में उसे चुनें ताकि सप्लायर खाता बने।', 'Supplier (for supplier ledger)': 'सप्लायर (खाते के लिए)', 'Invoice date': 'बिल की तारीख', 'added to supplier ledger': 'सप्लायर खाते में जुड़ा', 'Record a payment': 'भुगतान दर्ज करें', 'Cash taken from shop counter': 'दुकान के गल्ले से नकद', 'Save payment': 'भुगतान सेव करें', 'Send statement': 'स्टेटमेंट भेजें', 'Edit supplier': 'सप्लायर बदलें', 'Payment saved': 'भुगतान सेव हुआ', 'Supplier saved': 'सप्लायर सेव हुआ', 'Enter the supplier name': 'सप्लायर का नाम लिखें', 'Enter the amount paid': 'भुगतान की राशि लिखें', 'Cash paid to suppliers from counter': 'गल्ले से सप्लायर को नकद भुगतान', 'Platinum': 'प्लैटिनम', 'Gold': 'गोल्ड', 'Silver': 'सिल्वर', 'Regulars': 'नियमित', 'Udhar due': 'उधार बाकी', 'Defaulters': 'डिफ़ॉल्टर', 'Defaulter': 'डिफ़ॉल्टर', 'Tier': 'श्रेणी', 'Visits': 'विज़िट', 'Total spend': 'कुल खर्च', 'Last visit': 'आखिरी विज़िट', 'Favourite': 'पसंदीदा', 'Profile': 'प्रोफ़ाइल', 'Average spend': 'औसत खर्च', 'Average bill': 'औसत बिल', 'Customer since': 'कब से ग्राहक', 'Recent bills': 'हाल के बिल', 'Reminder': 'रिमाइंडर', 'Mark as defaulter': 'डिफ़ॉल्टर चिह्नित करें', 'Remove defaulter flag': 'डिफ़ॉल्टर हटाएँ', 'Marked as defaulter — salesmen will see a warning at billing': 'डिफ़ॉल्टर चिह्नित — बिलिंग पर सेल्समैन को चेतावनी दिखेगी', 'Defaulter flag removed': 'डिफ़ॉल्टर हटाया गया', 'Marked as defaulter — check old udhar before giving more credit.': 'यह ग्राहक डिफ़ॉल्टर है — और उधार देने से पहले पुराना उधार देखें।', 'Customers appear here when you add a name or mobile number to a bill.': 'बिल में नाम या मोबाइल जोड़ने पर ग्राहक यहाँ दिखेंगे।', 'Due for': 'कितने दिन से', 'customers over 30 days': 'ग्राहक 30 दिन से ज़्यादा', 'Stock alerts & loyalty': 'स्टॉक अलर्ट और लॉयल्टी', 'Order list keeps stock for (days)': 'ऑर्डर लिस्ट कितने दिन का स्टॉक रखे', '“Running low” at or below (days)': '“कम स्टॉक” कितने दिन पर', 'Gold customer from (lifetime spend ₹)': 'गोल्ड ग्राहक (कुल खर्च ₹ से)', 'Platinum customer from (₹)': 'प्लैटिनम ग्राहक (₹ से)', 'Saved': 'सेव हुआ',
  'AI scan purchase invoice': 'AI से खरीद बिल स्कैन करें', 'Photo or PDF of the depot / supplier bill — AI reads every line, adds new products to the catalog and the stock in one go.': 'डिपो / सप्लायर बिल की फ़ोटो या PDF — AI हर लाइन पढ़ता है, नए प्रोडक्ट कैटलॉग में और स्टॉक एक साथ जोड़ देता है।', 'Reading the invoice…': 'बिल पढ़ा जा रहा है…', 'page': 'पेज', 'pages': 'पेज', 'this takes 10–40 seconds': 'इसमें 10–40 सेकंड लगते हैं', 'Check the invoice': 'बिल जाँचें', 'AI read this from your invoice. Check each line — pick the right product or add it as new — then add everything to stock in one go.': 'AI ने आपके बिल से यह पढ़ा है। हर लाइन जाँचें — सही प्रोडक्ट चुनें या नया जोड़ें — फिर सब एक साथ स्टॉक में जोड़ें।', 'On the invoice': 'बिल में', 'Product in MuneemX': 'MuneemX में प्रोडक्ट', 'Cost / bottle': 'लागत / बोतल', 'Amount': 'राशि', 'check': 'जाँचें', 'Add as new product': 'नए प्रोडक्ट के रूप में जोड़ें', 'cost now': 'अभी लागत', 'Brand': 'ब्रांड', 'Variant': 'वेरिएंट', 'Barcode (optional)': 'बारकोड (वैकल्पिक)', 'lines': 'लाइनें', 'at cost': 'लागत पर', 'Invoice total': 'बिल कुल', 'difference': 'अंतर', 'taxes / duty / missing lines': 'टैक्स / ड्यूटी / छूटी लाइनें', 'new products will be added to the catalog': 'नए प्रोडक्ट कैटलॉग में जुड़ेंगे', 'Update cost price of matched products': 'मिलते प्रोडक्ट की लागत अपडेट करें', 'Add': 'जोड़ें', 'bottles to stock': 'बोतलें स्टॉक में', 'Tick at least one line with bottles': 'कम से कम एक लाइन चुनें', 'new products added': 'नए प्रोडक्ट जुड़े', 'cost prices updated': 'लागत अपडेट हुई',
  '3 credits': '3 क्रेडिट', 'credits left': 'क्रेडिट बचे',
  'AI Manager': 'AI मैनेजर', 'Daily report': 'दैनिक रिपोर्ट', 'sales of the last': 'पिछले', 'keep stock for': 'स्टॉक रखें', 'days': 'दिन', 'Yesterday\'s sales': 'कल की बिक्री', 'vs 7-day average': '7 दिन औसत से', 'Stock alerts': 'स्टॉक अलर्ट', 'below 20% of demand': 'मांग के 20% से कम', 'Purchase plan': 'खरीद योजना', 'cartons': 'कार्टन', 'Offers live now': 'अभी चालू ऑफ़र', 'no offer running': 'कोई ऑफ़र नहीं', 'Stock alert — order now': 'स्टॉक अलर्ट — अभी ऑर्डर करें', 'Send alert': 'अलर्ट भेजें', 'Sold / day': 'बिक्री / दिन', 'Days left': 'दिन बचे', 'Buy (cartons)': 'खरीदें (कार्टन)', 'Receive this order': 'यह ऑर्डर प्राप्त करें', 'Pricing & offers': 'कीमत और ऑफ़र', 'New rule': 'नया नियम', 'Quick start': 'जल्दी शुरू करें', 'Live now': 'अभी चालू', 'Scheduled': 'तय', 'Off': 'बंद', 'Turn on': 'चालू करें', 'Turn off': 'बंद करें', 'AI Manager\'s advice': 'AI मैनेजर की सलाह', 'Get today\'s advice': 'आज की सलाह लें', 'Refresh': 'फिर से बनाएं', 'credits': 'क्रेडिट', 'Do today': 'आज करें', 'Suggested offers': 'सुझाए गए ऑफ़र', 'Create this offer': 'यह ऑफ़र बनाएं', 'AI Manager is studying your sales and stock…': 'AI मैनेजर आपकी बिक्री और स्टॉक देख रहा है…', 'AI Manager\'s advice is ready': 'AI मैनेजर की सलाह तैयार है', 'Price rules saved': 'कीमत नियम सेव हुए', 'products are': 'प्रोडक्ट', 'product is': 'प्रोडक्ट', 'below 20% of demand — order now': 'मांग के 20% से कम हैं — अभी ऑर्डर करें', 'See purchase plan': 'खरीद योजना देखें', 'Offers applied · never above MRP': 'ऑफ़र लागू · MRP से ज़्यादा कभी नहीं', 'offers': 'ऑफ़र', 'Selling above the printed MRP is illegal in India, so MuneemX never bills above MRP. Use a lower everyday price (e.g. 5% off) and a time rule to go back up to MRP after 8 PM, or run festival offers.': 'भारत में छपे MRP से ज़्यादा में बेचना गैरकानूनी है, इसलिए MuneemX कभी MRP से ऊपर बिल नहीं बनाता। रोज़ की कम कीमत (जैसे 5% छूट) रखें और रात 8 बजे के बाद MRP पर वापस जाने का समय नियम लगाएं, या त्योहार ऑफ़र चलाएं।',
  'Card': 'कार्ड', 'Salesperson': 'सेल्समैन', 'me': 'मैं', 'empty': 'खाली', 'New bill': 'नया बिल', 'Remove this bill': 'यह बिल हटाएं', 'Remove?': 'हटाएं?', 'Keep this customer waiting and start a new bill': 'इस ग्राहक को रोकें और नया बिल शुरू करें', 'This bill is empty — scan bottles to start it': 'यह बिल खाली है — बोतल स्कैन करें', 'Up to 9 open bills — finish one first': '9 बिल तक खुले रह सकते हैं — पहले एक पूरा करें', 'kept on hold': 'रोका गया', 'new bill started': 'नया बिल शुरू', 'Swipe, insert or tap the card on the card machine for': 'कार्ड मशीन पर कार्ड स्वाइप/टैप करें, राशि', 'Card last 4 digits / approval code (optional)': 'कार्ड के आखिरी 4 अंक / अप्रूवल कोड (वैकल्पिक)', 'Card payment approved': 'कार्ड भुगतान स्वीकृत', 'Tick “Card payment approved”': '“कार्ड भुगतान स्वीकृत” पर टिक करें', 'Card payments (check card machine settlement)': 'कार्ड भुगतान (कार्ड मशीन सेटलमेंट जांचें)', 'Next bill': 'अगला बिल', 'Confirm & lock': 'पक्का करें', 'qty': 'मात्रा', 'scan box': 'स्कैन बॉक्स', 'Number-key shortcuts are off': 'नंबर शॉर्टकट बंद हैं', 'Number-key shortcuts on': 'नंबर शॉर्टकट चालू', 'Number-key shortcuts off': 'नंबर शॉर्टकट बंद', 'Card payment marked approved — press 0 again to lock the bill': 'कार्ड भुगतान स्वीकृत — बिल पक्का करने के लिए फिर 0 दबाएं', 'Payment marked received — press 0 again to lock the bill': 'भुगतान मिला — बिल पक्का करने के लिए फिर 0 दबाएं',
  'you': 'आप', 'was taken over by': 'को अब संभाल रहे हैं', 'was closed on another counter': 'दूसरे काउंटर पर बंद हुआ', 'Being billed by': 'बिल बना रहे हैं', 'updated': 'अपडेट', 'No bottles scanned yet.': 'अभी कोई बोतल स्कैन नहीं हुई।', 'This bill is locked to the person billing it, so two people never add to the same bill. Your next scan goes into your own bill.': 'यह बिल उसी व्यक्ति के लिए लॉक है जो इसे बना रहा है, ताकि दो लोग एक ही बिल में न जोड़ें। आपका अगला स्कैन आपके अपने बिल में जाएगा।', 'Take over this bill': 'यह बिल मैं संभालूं', 'is now yours': 'अब आपका है', 'Print all barcodes': 'सभी बारकोड प्रिंट करें', 'Every active product with a real, scannable barcode. Print it, or choose “Save as PDF” in the print window to download a PDF.': 'हर चालू प्रोडक्ट का असली, स्कैन होने वाला बारकोड। प्रिंट करें, या प्रिंट विंडो में “Save as PDF” चुनकर PDF डाउनलोड करें।', 'Layout': 'लेआउट', 'A4 sheet — labels, 3 across': 'A4 शीट — लेबल, एक लाइन में 3', 'Label printer — 50 × 25 mm': 'लेबल प्रिंटर — 50 × 25 mm', 'A4 list — product, MRP & barcode': 'A4 लिस्ट — प्रोडक्ट, MRP और बारकोड', 'Copies of each': 'हर एक की कॉपी', 'Search product or barcode (optional)': 'प्रोडक्ट या बारकोड खोजें (वैकल्पिक)', 'Only products in stock': 'सिर्फ स्टॉक वाले प्रोडक्ट', 'at any shop': 'किसी भी दुकान पर', 'Also extra linked barcodes (carton / other codes)': 'जुड़े हुए अतिरिक्त बारकोड भी (कार्टन / दूसरे कोड)', 'products': 'प्रोडक्ट', 'labels': 'लेबल', 'barcodes': 'बारकोड', 'A4 pages': 'A4 पेज', 'Print / Save PDF': 'प्रिंट / PDF सेव', 'Product barcodes': 'प्रोडक्ट बारकोड', 'Printed': 'प्रिंट',
};

// Patterns for text that contains numbers or names.
const HI_RX = [
  [/^MuneemX plan ends in (\d+) days? \((.+)\)\.$/, (m, n, d) => `MuneemX प्लान ${n} दिन में समाप्त होगा (${d})।`],
  [/^Free trial ends in (\d+) days? \((.+)\)\.$/, (m, n, d) => `फ़्री ट्रायल ${n} दिन में समाप्त होगा (${d})।`],
  [/^MuneemX plan expired on (.+)\.$/, (m, d) => `MuneemX प्लान ${d} को समाप्त हो गया।`],
  [/^(\d+) of (\d+|unlimited)$/, (m, a, b) => `${a} / ${b === 'unlimited' ? 'असीमित' : b}`],
  [/^(\d+) days left$/, (m, n) => `${n} दिन बाकी`],
  [/^(.+) is not in your (.+) plan\. Contact MuneemX to upgrade\.$/, (m, f, p) => `${f} आपके ${p} प्लान में शामिल नहीं है। अपग्रेड के लिए MuneemX से संपर्क करें।`],
  [/^(\d+) bills · (\d+) bottles$/, (m, a, b) => `${a} बिल · ${b} बोतलें`],
  [/^Discounts (.+)$/, (m, x) => `छूट ${x}`],
  [/^Carton × (\d+)$/, (m, n) => `कार्टन × ${n}`],
  [/^Gross sales \((\d+) bills\)$/, (m, n) => `कुल बिक्री (${n} बिल)`],
  [/^Payroll so far \((.+)\)$/, (m, x) => `अब तक का वेतन (${x})`],
  [/^Confirm & lock bill · (.+)$/, (m, x) => `कन्फ़र्म करें और बिल लॉक करें · ${x}`],
  [/^Avg bill (.+)$/, (m, x) => `औसत बिल ${x}`],
  [/^Margin (.+) · expenses (.+)$/, (m, a, b) => `मार्जिन ${a} · खर्च ${b}`],
  [/^Gross margin \((.+)\)$/, (m, x) => `सकल मार्जिन (${x})`],
  [/^All shops \((\d+)\)$/, (m, n) => `सभी दुकानें (${n})`],
  [/^PIN \((\d) digits\)$/, (m, n) => `पिन (${n} अंक)`],
  [/^(\d+)% digital$/, (m, n) => `${n}% डिजिटल`],
  [/^(\d+) items?$/, (m, n) => `${n} आइटम`],
  [/^(\d+) bills$/, (m, n) => `${n} बिल`],
  [/^(\d+) broken$/, (m, n) => `${n} टूटे`],
  [/^(\d+) left$/, (m, n) => `${n} बचे`],
  [/^stock (\d+)$/, (m, n) => `स्टॉक ${n}`],
  [/^Customer is (\d+)\+ \(legal drinking age checked\)$/, (m, n) => `ग्राहक ${n}+ उम्र का है (उम्र जाँची)`],
  [/^Short by (.+)$/, (m, x) => `${x} कम है`], [/^Excess cash (.+)$/, (m, x) => `${x} नकद ज़्यादा है`],
  [/^Earned = monthly salary ÷ (\d+) days/, (m, n) => `कमाया = मासिक वेतन ÷ ${n} दिन × (हाज़िर + ½ आधे दिन)। कमीशन सेल्समैन के लॉक बिलों का % है। भुगतान पर वेतन खर्च जुड़ता है।`],
  [/^Stock lock: only (\d+) of (.+) in stock/, (m, n, x) => `स्टॉक लॉक: ${x} सिर्फ़ ${n} स्टॉक में`],
  [/^Stock lock — only (\d+) of (.+) in stock at this shop\.$/, (m, n, x) => `स्टॉक लॉक — इस दुकान पर ${x} सिर्फ़ ${n} स्टॉक में।`],
  [/^Too many wrong PINs for (.+)\. Try again in 15 minutes\.$/, (m, x) => `${x} के लिए बहुत बार गलत पिन। 15 मिनट बाद कोशिश करें।`],
  [/^Approval expired — ask the manager to enter the PIN again$/, () => 'मंज़ूरी की समय-सीमा ख़त्म — मैनेजर से फिर पिन डलवाएँ'],
  [/^Bill (\S+) locked\. Stock updated\.$/, (m, x) => `बिल ${x} लॉक हुआ। स्टॉक अपडेट हुआ।`],
  [/^Void bill (\S+)\?$/, (m, x) => `बिल ${x} रद्द करें?`],
  [/^Attendance — (.+)$/, (m, x) => `हाज़िरी — ${x}`],
  [/^Profit & loss — (.+) to date$/, (m, x) => `लाभ-हानि — ${x} अब तक`],
  [/^(.+) can now sign in$/, (m, x) => `${x} अब लॉगिन कर सकता है`],
  [/^Signed in as (.+)\. This creates your branded workspace, first shop and owner profile\.$/, (m, x) => `${x} के रूप में लॉगिन। इससे आपका ब्रांडेड वर्कस्पेस, पहली दुकान और मालिक प्रोफ़ाइल बनेगी।`],
  [/^Platform admin viewing$/, () => 'प्लेटफ़ॉर्म एडमिन देख रहा है'],
  [/^(\d+) product\(s\) counted · net variance (.+) at cost$/, (m, n, x) => `${n} प्रोडक्ट गिने · कुल अंतर ${x} (लागत)`],
  [/^(\d+) products · (\d+) added by you · rest from MuneemX master list$/, (m, a, b) => `${a} प्रोडक्ट · ${b} आपके जोड़े · बाक़ी MuneemX मास्टर सूची से`],
  [/^(\d+) units · (.+) at cost$/, (m, a, b) => `${a} यूनिट · ${b} लागत`]
];

function t(s) {
  if (LANG.cur !== 'hi' || s == null) return s;
  const raw = String(s), k = raw.replace(/\s+/g, ' ').trim(); if (!k) return raw;
  let out = HI[k];
  if (out == null) for (const [rx, fn] of HI_RX) { const m = k.match(rx); if (m) { out = fn(...m); break; } }
  if (out == null && k.includes(' · ')) { const parts = k.split(' · '); const tr = parts.map(p => HI[p] != null ? HI[p] : p); if (tr.some((p, i) => p !== parts[i])) out = tr.join(' · '); }
  if (out == null) return raw;
  const lead = raw.match(/^\s*/)[0], trail = raw.match(/\s*$/)[0];
  return lead + out + trail;
}

// translate a DOM subtree in place (text nodes, placeholders, titles)
function translateTree(root) {
  if (LANG.cur !== 'hi' || !root) return;
  const w = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  const nodes = []; let n; while ((n = w.nextNode())) nodes.push(n);
  for (const node of nodes) {
    const p = node.parentElement; if (!p || p.closest('script,style,.mono,.notr')) continue;
    const v = node.nodeValue; if (!/[A-Za-z]{2}/.test(v)) continue;
    const tv = t(v); if (tv !== v) {
      if (p.tagName === 'OPTION' && !p.hasAttribute('value')) p.setAttribute('value', v.trim()); // keep the form value in English
      node.nodeValue = tv;
    }
  }
  const els = root.querySelectorAll ? root.querySelectorAll('[placeholder],[title]') : [];
  els.forEach(e => { if (e.placeholder) { const x = t(e.placeholder); if (x !== e.placeholder) e.placeholder = x; } if (e.title) { const x = t(e.title); if (x !== e.title) e.title = x; } });
}
(function () {
  let queued = false;
  const mo = new MutationObserver(() => { if (LANG.cur !== 'hi' || queued) return; queued = true; requestAnimationFrame(() => { queued = false; mo.disconnect(); translateTree(document.body); observe(); }); });
  const observe = () => mo.observe(document.body, { childList: true, subtree: true, characterData: true });
  document.addEventListener('DOMContentLoaded', () => { document.documentElement.lang = LANG.cur; observe(); });
})();
function setLang(l) { LANG.cur = l; try { localStorage.setItem('mx_lang', l); } catch (e) { } document.documentElement.lang = l; }
