require('dotenv').config();
const express = require('express');
const cors = require('cors');
const axios = require('axios');

const app = express();
const PORT = process.env.PORT || 3001;

app.use(cors());
app.use(express.json());

const OLLAMA_URL = 'http://127.0.0.1:11434/api/generate';

app.get('/', (req, res) => {
  res.send('AI QA Assistant Backend is running!');
});

app.post('/api/chat', async (req, res) => {
  const { prompt } = req.body;
  if (!prompt) return res.status(400).json({ error: 'Prompt is required' });

  try {
    const response = await axios.post(OLLAMA_URL, {
      model: 'phi3', prompt, stream: false
    }, { timeout: 300000 });

    res.json({ reply: response.data.response });
  } catch (error) {
    console.error('Error communicating with Ollama:', error.message);
    res.status(500).json({ error: 'Failed to communicate with local AI model. Ensure Ollama is running and phi3 model is pulled.' });
  }
});

app.post('/api/jira-test-cases', async (req, res) => {
  const { storyId, jiraDomain, jiraEmail, jiraToken } = req.body;
  if (!storyId) return res.status(400).json({ error: 'Jira Story ID is required' });

  const rawDomain = jiraDomain || process.env.JIRA_DOMAIN;
  const domain = rawDomain ? rawDomain.replace(/^https?:\/\//i, '').replace(/\/+$/, '') : null;
  const email = jiraEmail || process.env.JIRA_EMAIL;
  const token = jiraToken || process.env.JIRA_API_TOKEN;

  if (!domain || !email || !token) {
    return res.status(400).json({ error: 'Jira credentials are not configured. Please configure them in Settings.' });
  }

  try {
    console.log(`Fetching Jira story: https://${domain}/rest/api/2/issue/${storyId}`);

    const jiraRes = await axios.get(`https://${domain}/rest/api/2/issue/${storyId}`, {
      auth: { username: email, password: token },
      headers: { 'Accept': 'application/json' },
      timeout: 30000
    });

    const jiraData = jiraRes.data;
    const summary = jiraData.fields?.summary || 'No summary available';
    let description = jiraData.fields?.description || 'No description available';
    if (typeof description === 'object') description = extractTextFromADF(description);

    console.log(`Fetched story: "${summary}". Generating test cases...`);

    const prompt = `Act as a Senior QA Automation Engineer. I am providing a Jira user story below.
Please generate comprehensive test cases for it, including:
1. Positive Test Cases (Happy Path)
2. Negative Test Cases
3. Edge Cases
4. Security/Validation Considerations (if applicable)

Jira Story ID: ${storyId}
Title: ${summary}
Description: ${description}`;

    const ollamaRes = await axios.post(OLLAMA_URL, {
      model: 'phi3', prompt, stream: false
    }, { timeout: 300000 });

    res.json({ reply: ollamaRes.data.response });

  } catch (error) {
    console.error('Jira integration error:', error.message);
    if (error.response) {
      const status = error.response.status;
      if (status === 401 || status === 403) return res.status(401).json({ error: 'Jira Authentication Failed. Check your Email and API Token in Settings.' });
      if (status === 404) return res.status(404).json({ error: `Jira Story "${storyId}" not found.` });
    }
    res.status(500).json({ error: error.message || 'Failed to fetch Jira story or generate test cases.' });
  }
});

// Create Bug in Jira — AI generates description from summary
app.post('/api/jira-create-bug', async (req, res) => {
  const { summary, priority, jiraDomain, jiraEmail, jiraToken, projectKey } = req.body;

  if (!summary) return res.status(400).json({ error: 'Bug summary is required.' });

  const rawDomain = jiraDomain || process.env.JIRA_DOMAIN;
  const domain = rawDomain ? rawDomain.replace(/^https?:\/\//i, '').replace(/\/+$/, '') : null;
  const email = jiraEmail || process.env.JIRA_EMAIL;
  const token = jiraToken || process.env.JIRA_API_TOKEN;
  const project = projectKey || process.env.JIRA_PROJECT_KEY;

  if (!domain || !email || !token) {
    return res.status(400).json({ error: 'Jira credentials not configured. Please configure them in Settings.' });
  }
  if (!project) {
    return res.status(400).json({ error: 'Project Key is not configured. Please add it in Settings.' });
  }

  try {
    // Step 1: Generate bug description using AI
    console.log(`Generating AI bug description for: "${summary}"`);
    const aiPrompt = `You are a QA Engineer writing a Jira bug report. Based on the following bug summary, generate a professional and detailed bug description.

Bug Summary: "${summary}"

Write the description with these sections:
**Steps to Reproduce:**
(numbered steps)

**Expected Behavior:**
(what should happen)

**Actual Behavior:**
(what actually happens)

**Environment:**
(browser, OS, device - use generic defaults if unknown)

**Additional Notes:**
(any extra context or impact)

Keep it concise and professional.`;

    const aiRes = await axios.post(OLLAMA_URL, {
      model: 'phi3', prompt: aiPrompt, stream: false
    }, { timeout: 300000 });

    const aiDescription = aiRes.data.response;
    console.log('AI description generated. Creating bug in Jira...');

    // Step 2: Create the bug in Jira with the AI-generated description
    const issueData = {
      fields: {
        project: { key: project.toUpperCase() },
        summary: summary,
        description: aiDescription,
        issuetype: { name: 'Bug' },
        ...(priority && { priority: { name: priority } })
      }
    };

    const jiraRes = await axios.post(`https://${domain}/rest/api/2/issue`, issueData, {
      auth: { username: email, password: token },
      headers: { 'Accept': 'application/json', 'Content-Type': 'application/json' },
      timeout: 30000
    });

    const issueKey = jiraRes.data.key;
    const issueUrl = `https://${domain}/browse/${issueKey}`;

    console.log(`Bug created: ${issueKey}`);
    res.json({
      key: issueKey,
      url: issueUrl,
      description: aiDescription,
      message: `Bug ${issueKey} created successfully in project ${project}!`
    });

  } catch (error) {
    console.error('Bug creation error:', error.message);
    if (error.response) {
      const status = error.response.status;
      const errData = error.response.data;
      if (status === 401 || status === 403) return res.status(401).json({ error: 'Jira Authentication Failed. Check your credentials in Settings.' });
      if (status === 404) return res.status(404).json({ error: `Project "${projectKey}" not found. Check the Project Key in Settings.` });
      if (errData?.errors) return res.status(400).json({ error: `Jira validation: ${Object.values(errData.errors).join(', ')}` });
      if (errData?.errorMessages?.length) return res.status(400).json({ error: errData.errorMessages.join(', ') });
    }
    res.status(500).json({ error: error.message || 'Failed to create bug.' });
  }
});

function extractTextFromADF(node) {
  if (!node) return '';
  if (typeof node === 'string') return node;
  if (node.type === 'text') return node.text || '';
  if (node.content && Array.isArray(node.content)) return node.content.map(extractTextFromADF).join(' ');
  return '';
}

app.listen(PORT, () => {
  console.log(`Server running on http://localhost:${PORT}`);
});
