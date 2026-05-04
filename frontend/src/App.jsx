import React, { useState, useRef, useEffect } from 'react';
import { Send, Bot, User, Cpu, Download, Share2, ClipboardCheck, Link as LinkIcon, Settings, X, Eye, EyeOff, Bug, ExternalLink } from 'lucide-react';
import './App.css';

function App() {
  const [messages, setMessages] = useState([
    { role: 'ai', content: 'Hello! I am your local AI QA Assistant.\n\n• 🧪 Generate test cases by entering a Jira Story ID\n• 🐛 Create a bug — just enter the summary and AI will auto-generate the full description\n• 💬 Or just chat with me!' }
  ]);
  const [input, setInput] = useState('');
  const [jiraId, setJiraId] = useState('');

  const [bugSummary, setBugSummary] = useState('');
  const [bugPriority, setBugPriority] = useState('Medium');
  const [activeTab, setActiveTab] = useState('chat'); // 'chat' | 'bug'
  const [isLoading, setIsLoading] = useState(false);
  const [showSettings, setShowSettings] = useState(false);
  const [showToken, setShowToken] = useState(false);
  const [jiraConfig, setJiraConfig] = useState({
    domain: '', email: '', token: '', projectKey: ''
  });
  const messagesEndRef = useRef(null);

  const scrollToBottom = () => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  };

  useEffect(() => { scrollToBottom(); }, [messages]);

  useEffect(() => {
    const saved = localStorage.getItem('jiraConfig');
    if (saved) setJiraConfig(JSON.parse(saved));
  }, []);

  const handleSaveConfig = (e) => {
    e.preventDefault();
    localStorage.setItem('jiraConfig', JSON.stringify(jiraConfig));
    setShowSettings(false);
    setMessages(prev => [...prev, {
      role: 'ai',
      content: `✅ Jira credentials saved!\n\nDomain: ${jiraConfig.domain}\nProject Key: ${jiraConfig.projectKey || 'Not set'}\n\nYou can now generate test cases and create bugs directly in Jira.`
    }]);
  };

  const handleDownload = () => {
    const chatText = messages.map(msg => `${msg.role.toUpperCase()}:\n${msg.content}\n`).join('\n');
    const blob = new Blob([chatText], { type: 'text/plain' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'chat-history.txt';
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleShare = async () => {
    const chatText = messages.map(msg => `${msg.role.toUpperCase()}:\n${msg.content}\n`).join('\n');
    try {
      await navigator.clipboard.writeText(chatText);
      alert('Chat history copied to clipboard!');
    } catch {
      alert('Failed to copy to clipboard.');
    }
  };

  const handleChatSubmit = async (e) => {
    e.preventDefault();
    if (!input.trim() || isLoading) return;
    const userMsg = input.trim();
    setInput('');
    setMessages(prev => [...prev, { role: 'user', content: userMsg }]);
    await sendChat(userMsg);
  };

  const handleGenerateTests = async () => {
    if (!input.trim() || isLoading) return;
    const userStory = input.trim();
    setInput('');
    setMessages(prev => [...prev, { role: 'user', content: `Generate test cases for:\n\n${userStory}` }]);
    const prompt = `Act as a Senior QA Automation Engineer. I am providing a Jira user story below. 
Please generate comprehensive test cases for it, including:
1. Positive Test Cases (Happy Path)
2. Negative Test Cases
3. Edge Cases
4. Security/Validation Considerations (if applicable)

Jira User Story:
${userStory}`;
    await sendChat(prompt);
  };

  const handleJiraSubmit = async (e) => {
    e.preventDefault();
    if (!jiraId.trim() || isLoading) return;
    if (!jiraConfig.domain || !jiraConfig.email || !jiraConfig.token) {
      setMessages(prev => [...prev, { role: 'ai', content: '⚠️ Jira credentials not configured. Please click ⚙️ Settings to enter your credentials.' }]);
      setShowSettings(true);
      return;
    }
    const id = jiraId.trim();
    setJiraId('');
    setMessages(prev => [...prev, { role: 'user', content: `Fetching Jira Story [${id}] and generating test cases...` }]);
    setIsLoading(true);
    try {
      const response = await fetch('http://localhost:3001/api/jira-test-cases', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          storyId: id,
          jiraDomain: jiraConfig.domain,
          jiraEmail: jiraConfig.email,
          jiraToken: jiraConfig.token
        })
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || 'Failed');
      setMessages(prev => [...prev, { role: 'ai', content: data.reply }]);
    } catch (error) {
      setMessages(prev => [...prev, { role: 'ai', content: `❌ Error: ${error.message}` }]);
    } finally {
      setIsLoading(false);
    }
  };

  const sendChat = async (prompt) => {
    setIsLoading(true);
    try {
      const response = await fetch('http://localhost:3001/api/chat', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ prompt })
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || 'Failed');
      setMessages(prev => [...prev, { role: 'ai', content: data.reply }]);
    } catch (error) {
      setMessages(prev => [...prev, { role: 'ai', content: `❌ Error: ${error.message}` }]);
    } finally {
      setIsLoading(false);
    }
  };

  // Create bug directly from bug tab inputs
  const handleCreateBug = async (e) => {
    e.preventDefault();
    if (!bugSummary.trim() || isLoading) return;

    if (!jiraConfig.domain || !jiraConfig.email || !jiraConfig.token) {
      setMessages(prev => [...prev, { role: 'ai', content: '⚠️ Jira credentials not configured. Please click ⚙️ Settings to enter your credentials.' }]);
      setShowSettings(true);
      return;
    }
    if (!jiraConfig.projectKey) {
      setMessages(prev => [...prev, { role: 'ai', content: '⚠️ Project Key is not set. Please click ⚙️ Settings and add your Jira Project Key.' }]);
      setShowSettings(true);
      return;
    }

    setMessages(prev => [...prev, { role: 'user', content: `🐛 Creating bug in [${jiraConfig.projectKey}]:\n\nSummary: ${bugSummary}\nPriority: ${bugPriority}\n\n⏳ AI is generating the description...` }]);
    setIsLoading(true);

    try {
      const response = await fetch('http://localhost:3001/api/jira-create-bug', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          projectKey: jiraConfig.projectKey,
          summary: bugSummary,
          priority: bugPriority,
          jiraDomain: jiraConfig.domain,
          jiraEmail: jiraConfig.email,
          jiraToken: jiraConfig.token
        })
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || 'Failed to create bug');

      setBugSummary('');
      setActiveTab('chat');
      setMessages(prev => [...prev, {
        role: 'ai',
        content: `✅ Bug created successfully!\n\nIssue Key: ${data.key}\nProject: ${jiraConfig.projectKey}\nPriority: ${bugPriority}\n\nThe AI-generated description has been added to the Jira ticket.`,
        bugLink: data.url
      }]);
    } catch (error) {
      setMessages(prev => [...prev, { role: 'ai', content: `❌ Error creating bug: ${error.message}` }]);
    } finally {
      setIsLoading(false);
    }
  };

  const isJiraConfigured = jiraConfig.domain && jiraConfig.email && jiraConfig.token;

  return (
    <div className="app-container">
      <header className="header">
        <Cpu size={32} color="#c084fc" />
        <h1>Local AI Assistant (Phi-3)</h1>
        <div className="header-actions">
          <button className="settings-icon-btn" onClick={() => setShowSettings(true)} title="Configure Jira Settings">
            <Settings size={20} />
          </button>
        </div>
      </header>

      <main className="chat-container">
        {messages.map((msg, idx) => (
          <div key={idx} className={`message ${msg.role}`}>
            <div className="avatar">
              {msg.role === 'ai' ? <Bot size={24} color="#f8fafc" /> : <User size={24} color="#f8fafc" />}
            </div>
            <div className="message-bubble">
              <div className="message-content">{msg.content}</div>
              {msg.bugLink && (
                <a href={msg.bugLink} target="_blank" rel="noreferrer" className="bug-link-btn">
                  <ExternalLink size={14} /> Open in Jira
                </a>
              )}
            </div>
          </div>
        ))}
        {isLoading && (
          <div className="message ai">
            <div className="avatar"><Bot size={24} color="#f8fafc" /></div>
            <div className="message-bubble">
              <div className="loading-dots"><span></span><span></span><span></span></div>
            </div>
          </div>
        )}
        <div ref={messagesEndRef} />
      </main>

      <footer className="input-container">
        {/* Jira fetch story bar */}
        <div className="jira-section">
          <form onSubmit={handleJiraSubmit} className="jira-input-wrapper">
            <div className="jira-badge"><LinkIcon size={12} /><span>JIRA</span></div>
            <input type="text" placeholder="Enter Story ID to generate test cases (e.g. SCRUM-5)"
              value={jiraId} onChange={(e) => setJiraId(e.target.value)} disabled={isLoading} />
            <div className={`jira-status-dot ${isJiraConfigured ? 'configured' : 'not-configured'}`}
              title={isJiraConfigured ? `Connected to ${jiraConfig.domain}` : 'Not configured'} />
            <button type="submit" className="jira-btn" disabled={!jiraId.trim() || isLoading}>Generate Tests</button>
            <button type="button" className="settings-btn" onClick={() => setShowSettings(true)} title="Jira Settings">
              <Settings size={18} />
            </button>
          </form>
        </div>

        {/* Tab switcher */}
        <div className="tab-bar">
          <button className={`tab-btn ${activeTab === 'chat' ? 'active' : ''}`} onClick={() => setActiveTab('chat')}>
            <Send size={14} /> Chat
          </button>
          <button className={`tab-btn ${activeTab === 'bug' ? 'active bug-tab' : ''}`} onClick={() => setActiveTab('bug')}>
            <Bug size={14} /> Create Bug
          </button>
        </div>

        {/* Chat input */}
        {activeTab === 'chat' && (
          <form onSubmit={handleChatSubmit} className="input-wrapper">
            <input type="text" value={input} onChange={(e) => setInput(e.target.value)}
              placeholder="Type a message or paste a user story..." disabled={isLoading} />
            <button type="button" className="secondary-btn" onClick={handleDownload} title="Download"><Download size={20} /></button>
            <button type="button" className="secondary-btn" onClick={handleShare} title="Copy"><Share2 size={20} /></button>
            <button type="button" className="secondary-btn test-case-btn" onClick={handleGenerateTests}
              disabled={!input.trim() || isLoading}>
              <ClipboardCheck size={20} /><span>Generate Tests</span>
            </button>
            <button type="submit" disabled={!input.trim() || isLoading}><Send size={20} /></button>
          </form>
        )}

        {/* Bug creation input */}
        {activeTab === 'bug' && (
          <form onSubmit={handleCreateBug} className="bug-form">
            <div className="bug-ai-hint">🤖 AI will automatically generate the full bug description from your summary</div>
            <div className="bug-form-row">
              <input type="text" className="bug-summary-input" placeholder="Describe the bug briefly (e.g. Login button not working on mobile)"
                value={bugSummary} onChange={(e) => setBugSummary(e.target.value)} disabled={isLoading} />
              <select value={bugPriority} onChange={(e) => setBugPriority(e.target.value)} className="priority-select" disabled={isLoading}>
                <option value="Highest">🔴 Highest</option>
                <option value="High">🟠 High</option>
                <option value="Medium">🟡 Medium</option>
                <option value="Low">🔵 Low</option>
                <option value="Lowest">⚪ Lowest</option>
              </select>
              <button type="submit" className="create-bug-submit" disabled={!bugSummary.trim() || isLoading}>
                <Bug size={18} />
                <span>{isLoading ? 'Creating...' : 'Create Bug'}</span>
              </button>
            </div>
            {jiraConfig.projectKey && (
              <p className="bug-project-hint">🎯 Will be created in project: <strong>{jiraConfig.projectKey}</strong></p>
            )}
            {!jiraConfig.projectKey && (
              <p className="bug-project-hint warn">⚠️ Project Key not set. <button type="button" className="inline-settings-link" onClick={() => setShowSettings(true)}>Open Settings →</button></p>
            )}
          </form>
        )}
      </footer>

      {/* Settings Modal */}
      {showSettings && (
        <div className="modal-overlay" onClick={() => setShowSettings(false)}>
          <div className="modal" onClick={(e) => e.stopPropagation()}>
            <div className="modal-header">
              <h2><Settings size={20} /> Jira Configuration</h2>
              <button className="modal-close" onClick={() => setShowSettings(false)}><X size={20} /></button>
            </div>
            <p className="modal-desc">Configure your Jira connection. Credentials are stored in your browser only.</p>
            <form onSubmit={handleSaveConfig} className="modal-form">
              <div className="form-group">
                <label>Jira Domain</label>
                <input type="text" placeholder="yourcompany.atlassian.net" value={jiraConfig.domain}
                  onChange={(e) => setJiraConfig({ ...jiraConfig, domain: e.target.value })} required />
              </div>
              <div className="form-row">
                <div className="form-group">
                  <label>Jira Email</label>
                  <input type="email" placeholder="your.email@company.com" value={jiraConfig.email}
                    onChange={(e) => setJiraConfig({ ...jiraConfig, email: e.target.value })} required />
                </div>
                <div className="form-group">
                  <label>Project Key</label>
                  <input type="text" placeholder="e.g. SCRUM" value={jiraConfig.projectKey}
                    onChange={(e) => setJiraConfig({ ...jiraConfig, projectKey: e.target.value.toUpperCase() })} />
                </div>
              </div>
              <div className="form-group">
                <label>Jira API Token <a href="https://id.atlassian.com/manage-profile/security/api-tokens" target="_blank" rel="noreferrer" className="token-link">(Generate token →)</a></label>
                <div className="token-input-wrapper">
                  <input type={showToken ? 'text' : 'password'} placeholder="Paste your Jira API token"
                    value={jiraConfig.token} onChange={(e) => setJiraConfig({ ...jiraConfig, token: e.target.value })} required />
                  <button type="button" className="toggle-token" onClick={() => setShowToken(!showToken)}>
                    {showToken ? <EyeOff size={16} /> : <Eye size={16} />}
                  </button>
                </div>
              </div>
              <div className="modal-actions">
                <button type="button" className="cancel-btn" onClick={() => setShowSettings(false)}>Cancel</button>
                <button type="submit" className="save-btn">Save Configuration</button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}

export default App;
