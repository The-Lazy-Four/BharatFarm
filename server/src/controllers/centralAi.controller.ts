import { Request, Response } from 'express';
import { AiClient } from '../utils/aiClient.js';
import { ApiResponse } from '../utils/apiResponse.js';
import { logger } from '../utils/logger.js';
import { AiCache } from '../utils/aiCache.js';

export class CentralAiController {
  /**
   * POST /api/ai/chat
   */
  chat = async (req: Request, res: Response): Promise<void> => {
    try {
      const { message, history = [], language = 'en', context = {} } = req.body || {};
      if (!message || typeof message !== 'string' || !message.trim()) {
        ApiResponse.error(res, 'Message is required', 'VALIDATION_ERROR', 400);
        return;
      }

      if (!AiClient.isConfigured()) {
        ApiResponse.success(res, {
          reply: this.buildRuleBasedReply(message, language),
          source: 'RULE_BASED_FALLBACK',
        });
        return;
      }

      const langLabel = language === 'hi' ? 'Hindi' : language === 'bn' ? 'Bengali' : 'English';
      const systemPrompt = `You are Sahayak, BharatFarm's helpful agricultural advisor for Indian farmers. Respond clearly and practically in ${langLabel}. Do not fabricate live mandi prices or live weather numbers; direct the farmer to Live Mandi or Climate Risk in BharatFarm for live figures. Farmer context: ${JSON.stringify(context)}.`;
      const messages = [
        { role: 'system' as const, content: systemPrompt },
        ...Array.isArray(history)
          ? history
              .filter((m: any) => m && typeof m.content === 'string' && (m.role === 'user' || m.role === 'assistant'))
              .slice(-8)
          : [],
        { role: 'user' as const, content: message.trim() },
      ];

      const reply = await AiClient.chat(messages, { maxTokens: 600 });
      if (!reply || !reply.trim()) {
        ApiResponse.success(res, {
          reply: this.buildRuleBasedReply(message, language),
          source: 'RULE_BASED_FALLBACK',
        });
        return;
      }

      ApiResponse.success(res, {
        reply: reply.trim(),
        source: 'LIVE_AI',
      });
    } catch (error: any) {
      logger.error('Error in Sahayak AI chat (falling back to rule-based advisor):', error);
      const { message = '', language = 'en' } = req.body || {};
      ApiResponse.success(res, {
        reply: this.buildRuleBasedReply(String(message), String(language)),
        source: 'RULE_BASED_FALLBACK',
      });
    }
  };

  private buildRuleBasedReply(rawMessage: string, language: string): string {
    const q = rawMessage.toLowerCase();
    const isHi = language === 'hi';
    const isBn = language === 'bn';

    if (q.includes('mandi') || q.includes('price') || q.includes('sell') || q.includes('भाव') || q.includes('দর')) {
      if (isHi) return 'लाइव मंडी भाव और नज़दीकी बाज़ारों की तुलना के लिए भारतफार्म के "Live Mandi" सेक्शन को खोलें। परिवहन लागत कम करने के लिए आप "Shared Transport" में साझा वाहन भी बुक कर सकते हैं।';
      if (isBn) return 'লাইভ মাণ্ডি দর ও কাছাকাছি বাজারের তুলনার জন্য ভারতফার্মের "Live Mandi" সেকশন দেখুন। পরিবহন খরচ কমাতে "Shared Transport" থেকে যৌথ পরিবহন ব্যবহার করতে পারেন।';
      return 'To check verified mandi prices without guesswork, open "Live Mandi" in BharatFarm. You can also compare net profit after transport and join a pool in "Shared Transport" to lower your per-quintal cost.';
    }
    if (q.includes('weather') || q.includes('rain') || q.includes('climate') || q.includes('मौसम') || q.includes('আবহাওয়া')) {
      if (isHi) return 'अपने क्षेत्र के लाइव मौसम पूर्वानुमान और फसल जोखिम सलाह के लिए भारतफार्म का "Climate Risk" पेज देखें। भारी बारिश की संभावना होने पर सिंचाई और छिड़काव टालें।';
      if (isBn) return 'আপনার এলাকার লাইভ আবহাওয়া পূর্বাভাস ও ফসলের ঝুঁকি জানতে ভারতফার্মের "Climate Risk" পেজ দেখুন। ভারী বৃষ্টির সম্ভাবনা থাকলে সেচ ও স্প্রে স্থগিত রাখুন।';
      return 'For live local weather forecasts and field advisories, open "Climate Risk" in BharatFarm. Avoid spraying or irrigating right before heavy rainfall, and ensure field drainage channels are clear.';
    }
    if (q.includes('insurance') || q.includes('pm-kisan') || q.includes('scheme') || q.includes('बीमा') || q.includes('বিমা')) {
      if (isHi) return 'फसल बीमा (PMFBY) और सरकारी योजनाओं की जानकारी के लिए भारतफार्म के "Crop Insurance" और "Govt Schemes" सेक्शन देखें। आधार, भूमि रिकॉर्ड और बैंक विवरण तैयार रखें।';
      if (isBn) return 'ফসল বিমা (PMFBY) ও সরকারি প্রকল্পের তথ্যের জন্য ভারতফার্মের "Crop Insurance" এবং "Govt Schemes" দেখুন। আধার, জমির নথি ও ব্যাংক তথ্য সাথে রাখুন।';
      return 'Check "Crop Insurance" for satellite-backed crop cover and "Govt Schemes" in Basic Farmer Needs for PM-KISAN and state subsidies. Keep your Aadhaar, land record, and bank passbook ready.';
    }
    if (q.includes('nitrogen') || q.includes('fertilizer') || q.includes('disease') || q.includes('leaf') || q.includes('खाद') || q.includes('সার')) {
      if (isHi) return 'पत्तियों का पीला पड़ना अक्सर नाइट्रोजन की कमी का संकेत है। सटीक जाँच के लिए "Crop Health Scan" का उपयोग करें और मिट्टी परीक्षण के अनुसार यूरिया की संतुलित मात्रा दें।';
      if (isBn) return 'পাতা হলুদ হয়ে যাওয়া প্রায়ই নাইট্রোজেনের অভাবের লক্ষণ। সঠিক পরীক্ষার জন্য "Crop Health Scan" ব্যবহার করুন এবং মাটি পরীক্ষা অনুযায়ী সুষম সার প্রয়োগ করুন।';
      return 'Yellowing of older leaves often indicates nitrogen deficiency, while spots or curling may point to pests or fungal stress. Use "Crop Health Scan" in BharatFarm for a leaf check and apply balanced nutrients based on soil testing.';
    }
    if (q.includes('sow') || q.includes('crop') || q.includes('बुवाई') || q.includes('বপন')) {
      if (isHi) return 'बुवाई से पहले फसल चयन और कीमत जोखिम जानने के लिए भारतफार्म का "Before You Sow" टूल खोलें और अपना खेत पंजीकृत करें।';
      if (isBn) return 'বপনের আগে ফসল নির্বাচন ও দামের ঝুঁকি জানতে ভারতফার্মের "Before You Sow" টুল খুলুন এবং আপনার খামার নিবন্ধন করুন।';
      return 'Open "Before You Sow" in BharatFarm to compare seasonal crop suitability and price risk for your district. Registering your farm in "My Fields" gives more tailored guidance.';
    }

    if (isHi) return 'मैं सहायक हूँ। आप मुझसे फसल चयन, खाद, रोग, मंडी रणनीति, मौसम जोखिम, फसल बीमा या भारतफार्म के किसी भी टूल के बारे में पूछ सकते हैं।';
    if (isBn) return 'আমি সহায়ক। আপনি আমাকে ফসল নির্বাচন, সার, রোগবালাই, মাণ্ডি কৌশল, আবহাওয়ার ঝুঁকি, ফসল বিমা বা ভারতফার্মের যেকোনো টুল সম্পর্কে জিজ্ঞাসা করতে পারেন।';
    return 'I am Sahayak, your BharatFarm advisor. Ask me about crop selection, fertilizers, leaf diseases, mandi selling strategy, climate risk, crop insurance, or how to use any BharatFarm tool.';
  }

  /**
   * GET /api/ai/farm-advice
   */
  getDashboardAdvice = async (req: Request, res: Response): Promise<void> => {
    try {
      const { crop, state, location, landSize } = req.query;
      const cacheKey = `farm_advice_${crop || 'all'}_${state || 'all'}_${location || 'all'}`;
      
      const cached = AiCache.get<any>(cacheKey);
      if (cached) {
        ApiResponse.success(res, cached);
        return;
      }

      if (!AiClient.isConfigured()) {
        const fallback = {
          advice: 'Weather conditions are stable. Continue scheduled field irrigation and crop canopy inspections.',
          source: 'FALLBACK',
          isAiGenerated: false
        };
        ApiResponse.success(res, fallback);
        return;
      }

      const prompt = `You are an expert Indian agricultural advisor. Provide 2 concise sentences of actionable daily advice for a farmer growing ${crop || 'general crops'} in ${location || state || 'India'}. Plain text only.`;
      const response = await AiClient.chat([{ role: 'user', content: prompt }]);
      
      const result = {
        advice: response.trim() || 'Weather conditions are stable. Maintain standard irrigation schedules.',
        source: 'LIVE_AI',
        isAiGenerated: true
      };

      AiCache.set(cacheKey, result, 30 * 60 * 1000); // 30 mins
      ApiResponse.success(res, result);
    } catch (error: any) {
      logger.error('Error generating farm advice:', error);
      ApiResponse.success(res, {
        advice: 'Weather conditions are stable. Continue scheduled field irrigation.',
        source: 'FALLBACK',
        isAiGenerated: false
      });
    }
  };

  /**
   * POST /api/ai/marketplace-search
   */
  naturalMarketplaceSearch = async (req: Request, res: Response): Promise<void> => {
    try {
      const { query } = req.body;
      ApiResponse.success(res, {
        matchedProducts: [],
        explanation: `Searched for "${query}". Check out available options in the marketplace catalog.`,
        isAiGenerated: false
      });
    } catch (error: any) {
      ApiResponse.error(res, 'Failed to process natural search', error.message);
    }
  };

  /**
   * POST /api/ai/marketplace-explain
   */
  explainProduct = async (req: Request, res: Response): Promise<void> => {
    try {
      const { productId, farmerCrop } = req.body;
      ApiResponse.success(res, {
        explanation: `This product is suitable for ${farmerCrop || 'general agricultural use'}. Follow recommended label instructions.`,
        dosageTip: 'Apply during early morning or late afternoon for best results.',
        isAiGenerated: false
      });
    } catch (error: any) {
      ApiResponse.error(res, 'Failed to explain product', error.message);
    }
  };

  /**
   * POST /api/ai/groupbuying-assist
   */
  assistGroupBuying = async (req: Request, res: Response): Promise<void> => {
    try {
      ApiResponse.success(res, {
        advice: 'Group buying pools allow regional farmers to pool bulk orders for discounted pricing.',
        isAiGenerated: false
      });
    } catch (error: any) {
      ApiResponse.error(res, 'Failed to analyze group buy pool', error.message);
    }
  };
}
