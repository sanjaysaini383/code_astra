import type { ProjectType } from "./engine/types";

export interface Sample {
  id: string;
  label: string;
  projectType: ProjectType;
  text: string;
}

export const SAMPLES: Sample[] = [
  {
    id: "cafe",
    label: "Cafe website (English)",
    projectType: "website",
    text:
      "Hi Ravi, we're opening a cafe in Pune. Need a modern website quickly, something like bluetokai.com. Pages: home, menu, about, contact (maybe gallery). We'll send photos and the menu. Online ordering would be great if possible. Budget around 15k. Needs to be live before our opening on 20 Dec. Call me on 98765 43210.\n\nThanks, Suresh",
  },
  {
    id: "salon",
    label: "Salon (Hinglish)",
    projectType: "website",
    text: "Bhai ek simple website chahiye salon ke liye, jaldi se. Budget zyada nahi hai. Photos hum de denge. Login nahi chahiye. WhatsApp button daal dena.",
  },
  {
    id: "five-words",
    label: "Five words",
    projectType: "website",
    text: "Build a modern website quickly",
  },
  {
    id: "gym",
    label: "Gym, detailed (English)",
    projectType: "website",
    text:
      "I need a small brochure-style website for my gym in Bhopal. Core pages: Home, About, Membership & Pricing, Classes, Contact with Google Map and enquiry form. No blog needed. CMS so I can edit prices myself. Budget is ₹25,000 fixed. Two rounds of revisions. Should be live by 15 January. We already have the logo and photos. WordPress preferred. We will write the text ourselves.",
  },
  {
    id: "coaching-app",
    label: "Coaching web app",
    projectType: "webapp",
    text:
      "We run a coaching institute in Jaipur and want a portal where students log in, see their timetable, download PDFs and pay fees online via Razorpay. Admin panel for teachers to upload notes. Around 300 students. Need it before the new batch starts in April. Budget not yet finalised, tell us what it costs. Maybe an Android app later.",
  },
  {
    id: "hindi",
    label: "Sweet shop (Hindi)",
    projectType: "website",
    text:
      "नमस्ते, मेरी मिठाई की दुकान के लिए एक सिंपल वेबसाइट चाहिए। होम, मेनू और कॉन्टैक्ट पेज। फोटो हम भेज देंगे। बजट ज़्यादा नहीं है, और दिवाली से पहले चाहिए। ऑनलाइन ऑर्डर अभी नहीं चाहिए।",
  },
];
