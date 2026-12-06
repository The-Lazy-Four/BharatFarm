import React, { useState, useRef, useEffect } from 'react';
import { Send, RotateCcw, AlertCircle, Sparkles, MessageSquareText, Phone, MessageCircle } from 'lucide-react';
import { useLanguage } from '../../../../context/LanguageContext.js';
import { useAuth } from '../../../../context/AuthContext.js';
import { useIsMobile } from '../../../../hooks/useIsMobile.js';
import { ApiClient } from '../../../../services/apiClient.js';
import { PageHeader } from '../../../../components/ui/PageHeader.js';
import { MobileSahayakView } from '../components/MobileSahayakView.js';
import { WhatsAppSimulatorModal } from '../components/WhatsAppSimulatorModal.js';
import { CallSimulatorModal } from '../components/CallSimulatorModal.js';

interface ChatMessage {
  id: string;
  sender: 'ai' | 'user';
  text: string;
  error?: boolean;
}

const SUGGESTED_PROMPTS = {
  en: [
    'Which crop is best to sow this season in my district?',
    'How can I reduce transport cost when selling to a distant mandi?',
    'What are signs of nitrogen deficiency in wheat or paddy?',
    'How do I check eligibility for PM-KISAN or crop insurance?',
  ],
  hi: [
    'मेरे जिले में इस मौसम में कौन सी फसल बोना सबसे अच्छा है?',
    'दूर की मंडी में बेचते समय परिवहन खर्च कैसे कम करें?',
    'गेहूँ या धान में नाइट्रोजन की कमी के लक्षण क्या हैं?',
    'पीएम-किसान या फसल बीमा की पात्रता कैसे जाँचें?',
  ],
  bn: [
    'আমার জেলায় এই মৌসুমে কোন ফসল বপন করা সবচেয়ে ভালো?',
    'দূরের মাণ্ডিতে বিক্রি করার সময় পরিবহন খরচ কীভাবে কমাবো?',
    'গম বা ধানে নাইট্রোজেনের অভাবের লক্ষণ কী কী?',
    'পিএম-কিসান বা ফসল বিমার যোগ্যতা কীভাবে যাচাই করবো?',
  ],
};

export const SahayakPage: React.FC = () => {
  const { language } = useLanguage();
  const { user } = useAuth();
  const isMobile = useIsMobile();
  const lang = (language === 'hi' || language === 'bn' ? language : 'en') as 'en' | 'hi' | 'bn';

  const greeting =
    lang === 'hi'
      ? 'नमस्ते! मैं सहायक हूँ, आपका भारतफार्म कृषि सलाहकार। फसल, मंडी भाव, मौसम या योजनाओं के बारे में पूछें।'
      : lang === 'bn'
      ? 'নমস্কার! আমি সহায়ক, আপনার ভারতফার্ম কৃষি পরামর্শদাতা। ফসল, মাণ্ডি দর, আবহাওয়া বা প্রকল্প সম্পর্কে জিজ্ঞাসা করুন।'
      : 'Namaste! I am Sahayak, your BharatFarm agricultural advisor. Ask me about crops, mandi prices, weather, or government schemes.';

  const [messages, setMessages] = useState<ChatMessage[]>([
    { id: 'welcome', sender: 'ai', text: greeting },
  ]);
  const [input, setInput] = useState('');
  const [isLoading, setIsLoading] = useState(false);
  const [lastFailedPrompt, setLastFailedPrompt] = useState<string | null>(null);
  const [isWhatsAppOpen, setIsWhatsAppOpen] = useState(false);
  const [isCallOpen, setIsCallOpen] = useState(false);
  const bottomRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages, isLoading]);

  if (isMobile) {
    return <MobileSahayakView />;
  }

  const sendMessage = async (textToSend: string) => {
    const trimmed = textToSend.trim();
    if (!trimmed || isLoading) return;

    const userMsg: ChatMessage = {
      id: `user-${Date.now()}`,
      sender: 'user',
      text: trimmed,
    };

    const nextHistory = [...messages, userMsg];
    setMessages(nextHistory);
    setInput('');
    setLastFailedPrompt(null);
    setIsLoading(true);

    try {
      const res = await ApiClient.post<{ success: boolean; data?: { reply: string }; error?: { message: string } }>(
        '/ai/chat',
        {
          message: trimmed,
          language: lang,
          history: nextHistory
            .filter((m) => !m.error && m.id !== 'welcome')
            .map((m) => ({
              role: m.sender === 'user' ? 'user' : 'assistant',
              content: m.text,
            })),
          context: {
            state: user?.state,
            district: user?.district,
          },
        }
      );

      const reply = res.data?.data?.reply;
      if (!reply) {
        throw new Error(res.data?.error?.message || 'Empty response from AI advisor');
      }

      setMessages((prev) => [
        ...prev,
        { id: `ai-${Date.now()}`, sender: 'ai', text: reply },
      ]);
    } catch (err: any) {
      const errMsg =
        err?.response?.data?.error?.message ||
        err?.message ||
        (lang === 'hi'
          ? 'सहायक से संपर्क नहीं हो सका। कृपया पुनः प्रयास करें।'
          : lang === 'bn'
          ? 'সহায়কের সাথে সংযোগ করা যায়নি। অনুগ্রহ করে আবার চেষ্টা করুন।'
          : 'Could not reach Sahayak AI. Please try again.');
      setLastFailedPrompt(trimmed);
      setMessages((prev) => [
        ...prev,
        { id: `err-${Date.now()}`, sender: 'ai', text: errMsg, error: true },
      ]);
    } finally {
      setIsLoading(false);
    }
  };

  return (
    <div>
      <PageHeader
        eyebrow={lang === 'hi' ? 'कृषि सहायता' : lang === 'bn' ? 'কৃষি সহায়তা' : 'Agricultural Advisory'}
        title={lang === 'hi' ? 'सहायक — AI से बात करें' : lang === 'bn' ? 'সহায়ক — AI-এর সাথে কথা বলুন' : 'Sahayak — Talk to AI'}
        subtitle={
          lang === 'hi'
            ? 'फसल चयन, मंडी रणनीति, मौसम जोखिम और सरकारी योजनाओं पर तुरंत सलाह प्राप्त करें।'
            : lang === 'bn'
            ? 'ফসল নির্বাচন, মাণ্ডি কৌশল, আবহাওয়ার ঝুঁকি এবং সরকারি প্রকল্প সম্পর্কে তাৎক্ষণিক পরামর্শ পান।'
            : 'Get practical guidance on crop selection, mandi strategy, climate risk, and government schemes.'
        }
      />

      <div
        style={{
          display: 'grid',
          gridTemplateColumns: '1fr 300px',
          gap: '24px',
          alignItems: 'start',
        }}
      >
        {/* Main Chat Card */}
        <div
          style={{
            backgroundColor: '#FFFFFF',
            border: '1px solid var(--bf-border)',
            borderRadius: 'var(--bf-radius-lg)',
            boxShadow: 'var(--bf-shadow-sm)',
            display: 'flex',
            flexDirection: 'column',
            height: '580px',
            overflow: 'hidden',
          }}
        >
          {/* Messages */}
          <div
            style={{
              flex: 1,
              overflowY: 'auto',
              padding: '20px 24px',
              display: 'flex',
              flexDirection: 'column',
              gap: '14px',
              backgroundColor: '#FAFBF8',
            }}
          >
            {messages.map((msg) => (
              <div
                key={msg.id}
                style={{
                  display: 'flex',
                  justifyContent: msg.sender === 'user' ? 'flex-end' : 'flex-start',
                }}
              >
                <div
                  style={{
                    maxWidth: '78%',
                    padding: '12px 16px',
                    borderRadius: msg.sender === 'user' ? '16px 16px 4px 16px' : '16px 16px 16px 4px',
                    backgroundColor: msg.error
                      ? 'var(--bf-red-soft)'
                      : msg.sender === 'user'
                      ? 'var(--bf-forest-green)'
                      : '#FFFFFF',
                    color: msg.error
                      ? 'var(--bf-red)'
                      : msg.sender === 'user'
                      ? '#FFFFFF'
                      : 'var(--bf-charcoal)',
                    border: msg.sender === 'user' ? 'none' : `1px solid ${msg.error ? '#F0B9B6' : 'var(--bf-border)'}`,
                    fontSize: '0.92rem',
                    lineHeight: 1.55,
                    whiteSpace: 'pre-wrap',
                  }}
                >
                  {msg.error && (
                    <div style={{ display: 'flex', alignItems: 'center', gap: '6px', fontWeight: 700, marginBottom: '4px' }}>
                      <AlertCircle size={15} />
                      <span>{lang === 'hi' ? 'त्रुटि' : lang === 'bn' ? 'ত্রুটি' : 'Connection Error'}</span>
                    </div>
                  )}
                  {msg.text}
                </div>
              </div>
            ))}

            {isLoading && (
              <div style={{ display: 'flex', justifyContent: 'flex-start' }}>
                <div
                  style={{
                    padding: '12px 16px',
                    borderRadius: '16px 16px 16px 4px',
                    backgroundColor: '#FFFFFF',
                    border: '1px solid var(--bf-border)',
                    color: 'var(--bf-muted-grey)',
                    fontSize: '0.88rem',
                    display: 'flex',
                    alignItems: 'center',
                    gap: '8px',
                  }}
                >
                  <Sparkles size={15} />
                  <span>{lang === 'hi' ? 'सहायक सोच रहा है...' : lang === 'bn' ? 'সহায়ক চিন্তা করছে...' : 'Sahayak is thinking...'}</span>
                </div>
              </div>
            )}
            <div ref={bottomRef} />
          </div>

          {/* Retry bar if last request failed */}
          {lastFailedPrompt && !isLoading && (
            <div
              style={{
                padding: '8px 20px',
                backgroundColor: 'var(--bf-amber-soft)',
                borderTop: '1px solid #F3D69B',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                fontSize: '0.82rem',
                color: '#8A5A0A',
              }}
            >
              <span>{lang === 'hi' ? 'पिछला संदेश भेजा नहीं जा सका।' : lang === 'bn' ? 'আগের বার্তা পাঠানো যায়নি।' : 'Last message could not be delivered.'}</span>
              <button
                type="button"
                onClick={() => sendMessage(lastFailedPrompt)}
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: '6px',
                  padding: '5px 12px',
                  borderRadius: '6px',
                  border: '1px solid #D99B26',
                  backgroundColor: '#FFFFFF',
                  color: '#8A5A0A',
                  fontWeight: 600,
                  cursor: 'pointer',
                }}
              >
                <RotateCcw size={13} />
                <span>{lang === 'hi' ? 'पुनः प्रयास करें' : lang === 'bn' ? 'আবার চেষ্টা করুন' : 'Retry'}</span>
              </button>
            </div>
          )}

          {/* Input Bar */}
          <form
            onSubmit={(e) => {
              e.preventDefault();
              sendMessage(input);
            }}
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: '10px',
              padding: '14px 18px',
              borderTop: '1px solid var(--bf-border)',
              backgroundColor: '#FFFFFF',
            }}
          >
            <input
              type="text"
              value={input}
              onChange={(e) => setInput(e.target.value)}
              placeholder={
                lang === 'hi'
                  ? 'अपना सवाल यहाँ लिखें...'
                  : lang === 'bn'
                  ? 'আপনার প্রশ্ন এখানে লিখুন...'
                  : 'Ask Sahayak about crops, mandi prices, or schemes...'
              }
              aria-label="Ask Sahayak"
              style={{
                flex: 1,
                padding: '11px 14px',
                borderRadius: '10px',
                border: '1px solid var(--bf-border-strong)',
                fontSize: '0.92rem',
                outline: 'none',
                color: 'var(--bf-charcoal)',
              }}
            />
            <button
              type="submit"
              disabled={!input.trim() || isLoading}
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: '8px',
                padding: '11px 18px',
                borderRadius: '10px',
                border: 'none',
                backgroundColor: !input.trim() || isLoading ? 'var(--bf-border-strong)' : 'var(--bf-leaf-green)',
                color: '#FFFFFF',
                fontWeight: 600,
                fontSize: '0.9rem',
                cursor: !input.trim() || isLoading ? 'not-allowed' : 'pointer',
              }}
            >
              <Send size={16} />
              <span>{lang === 'hi' ? 'भेजें' : lang === 'bn' ? 'পাঠান' : 'Send'}</span>
            </button>
          </form>
        </div>

        {/* Suggested Prompts Sidebar */}
        <div
          style={{
            backgroundColor: '#FFFFFF',
            border: '1px solid var(--bf-border)',
            borderRadius: 'var(--bf-radius-lg)',
            padding: '20px',
            boxShadow: 'var(--bf-shadow-sm)',
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: '8px', marginBottom: '12px', color: 'var(--bf-forest-green)', fontWeight: 700, fontSize: '0.95rem' }}>
            <MessageSquareText size={18} />
            <span>{lang === 'hi' ? 'सुझाए गए प्रश्न' : lang === 'bn' ? 'প্রস্তাবিত প্রশ্ন' : 'Suggested Questions'}</span>
          </div>
          <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
            {SUGGESTED_PROMPTS[lang].map((prompt) => (
              <button
                key={prompt}
                type="button"
                onClick={() => sendMessage(prompt)}
                disabled={isLoading}
                style={{
                  textAlign: 'left',
                  padding: '10px 12px',
                  borderRadius: '10px',
                  border: '1px solid var(--bf-border)',
                  backgroundColor: 'var(--bf-bg-subtle)',
                  color: 'var(--bf-charcoal)',
                  fontSize: '0.83rem',
                  lineHeight: 1.4,
                  cursor: isLoading ? 'not-allowed' : 'pointer',
                }}
              >
                {prompt}
              </button>
            ))}
          </div>

          <div style={{ marginTop: '20px', paddingTop: '16px', borderTop: '1px solid var(--bf-border)' }}>
            <div style={{ fontWeight: 700, fontSize: '0.9rem', color: 'var(--bf-forest-green)', marginBottom: '10px' }}>
              {lang === 'hi' ? 'सीधी सहायता' : lang === 'bn' ? 'সরাসরি সহায়তা' : 'Direct Support'}
            </div>
            <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
              <button
                type="button"
                onClick={() => setIsCallOpen(true)}
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  gap: '8px',
                  padding: '10px 12px',
                  borderRadius: '10px',
                  border: 'none',
                  backgroundColor: 'var(--bf-forest-green)',
                  color: '#FFFFFF',
                  fontWeight: 600,
                  fontSize: '0.85rem',
                  cursor: 'pointer',
                }}
              >
                <Phone size={15} />
                <span>{lang === 'hi' ? 'कॉल सहायता' : lang === 'bn' ? 'কল সাপোর্ট' : 'Call Support'}</span>
              </button>

              <button
                type="button"
                onClick={() => setIsWhatsAppOpen(true)}
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  gap: '8px',
                  padding: '10px 12px',
                  borderRadius: '10px',
                  border: 'none',
                  backgroundColor: '#15803D',
                  color: '#FFFFFF',
                  fontWeight: 600,
                  fontSize: '0.85rem',
                  cursor: 'pointer',
                }}
              >
                <MessageCircle size={15} />
                <span>{lang === 'hi' ? 'व्हाट्सएप सहायता' : lang === 'bn' ? 'হোয়াটসঅ্যাপ সাপোর্ট' : 'WhatsApp Support'}</span>
              </button>
            </div>
          </div>
        </div>
      </div>

      <WhatsAppSimulatorModal isOpen={isWhatsAppOpen} onClose={() => setIsWhatsAppOpen(false)} />
      <CallSimulatorModal isOpen={isCallOpen} onClose={() => setIsCallOpen(false)} />
    </div>
  );
};
