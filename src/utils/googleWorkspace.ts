/**
 * Google Workspace API Client for Google Sheets, Google Drive, and Google Tasks.
 * Uses real OAuth Access Tokens obtained client-side via Firebase Google Auth.
 */

export interface GoogleSheetInfo {
  id: string;
  name: string;
  modifiedTime: string;
  webViewLink?: string;
}

export interface GoogleDriveFile {
  id: string;
  name: string;
  mimeType: string;
  size?: string;
  modifiedTime: string;
  webViewLink?: string;
}

export interface GoogleTaskList {
  id: string;
  title: string;
  updated?: string;
}

export interface GoogleTaskItem {
  id?: string;
  title: string;
  notes?: string;
  status?: 'needsAction' | 'completed';
  due?: string;
  updated?: string;
}

export interface ExportSheetResult {
  spreadsheetId: string;
  spreadsheetUrl: string;
  title: string;
  rowsCount: number;
}

// ==========================================
// 1. GOOGLE SHEETS APIS
// ==========================================

/**
 * Creates a brand new Google Spreadsheet in the user's Google Drive and populates data.
 */
export async function createAndExportSpreadsheet(
  title: string,
  headers: string[],
  rows: (string | number)[][],
  accessToken: string
): Promise<ExportSheetResult> {
  if (!accessToken) {
    throw new Error('Access token is required. Please sign in with Google first.');
  }

  // 1. Create empty spreadsheet
  const createRes = await fetch('https://sheets.googleapis.com/v4/spreadsheets', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${accessToken}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      properties: {
        title: title || `DCC_TA_Opname_${new Date().toISOString().slice(0, 10)}`,
      },
    }),
  });

  if (!createRes.ok) {
    const errText = await createRes.text();
    throw new Error(`Failed to create Google Spreadsheet: ${createRes.status} ${errText}`);
  }

  const createdData = await createRes.json();
  const spreadsheetId = createdData.spreadsheetId;
  const spreadsheetUrl = `https://docs.google.com/spreadsheets/d/${spreadsheetId}/edit`;

  // 2. Populate values
  const values = [headers, ...rows];
  const updateRes = await fetch(
    `https://sheets.googleapis.com/v4/spreadsheets/${spreadsheetId}/values/Sheet1!A1?valueInputOption=USER_ENTERED`,
    {
      method: 'PUT',
      headers: {
        Authorization: `Bearer ${accessToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        range: 'Sheet1!A1',
        majorDimension: 'ROWS',
        values,
      }),
    }
  );

  if (!updateRes.ok) {
    const errText = await updateRes.text();
    console.warn('Values update failed, spreadsheet created at:', spreadsheetUrl, errText);
  }

  // 3. Format header row (bold, frozen top row)
  try {
    await fetch(`https://sheets.googleapis.com/v4/spreadsheets/${spreadsheetId}:batchUpdate`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${accessToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        requests: [
          {
            updateSheetProperties: {
              properties: {
                sheetId: 0,
                gridProperties: {
                  frozenRowCount: 1,
                },
              },
              fields: 'gridProperties.frozenRowCount',
            },
          },
          {
            repeatCell: {
              range: {
                sheetId: 0,
                startRowIndex: 0,
                endRowIndex: 1,
              },
              cell: {
                userEnteredFormat: {
                  backgroundColor: { red: 0.12, green: 0.22, blue: 0.35 },
                  textFormat: { bold: true, foregroundColor: { red: 1, green: 1, blue: 1 } },
                },
              },
              fields: 'userEnteredFormat(backgroundColor,textFormat)',
            },
          },
        ],
      }),
    });
  } catch (formatErr) {
    console.warn('Optional header styling notice:', formatErr);
  }

  return {
    spreadsheetId,
    spreadsheetUrl,
    title,
    rowsCount: rows.length,
  };
}

/**
 * Reads row data from an existing user Google Spreadsheet.
 */
export async function fetchSpreadsheetRows(
  spreadsheetId: string,
  range = 'Sheet1!A1:Z500',
  accessToken: string
): Promise<{ headers: string[]; rows: string[][] }> {
  if (!accessToken) {
    throw new Error('Access token is required. Please sign in with Google first.');
  }

  const res = await fetch(
    `https://sheets.googleapis.com/v4/spreadsheets/${spreadsheetId}/values/${encodeURIComponent(range)}`,
    {
      headers: {
        Authorization: `Bearer ${accessToken}`,
      },
    }
  );

  if (!res.ok) {
    const errText = await res.text();
    throw new Error(`Failed to read Google Sheet: ${res.status} ${errText}`);
  }

  const data = await res.json();
  const rawValues: string[][] = data.values || [];
  if (rawValues.length === 0) {
    return { headers: [], rows: [] };
  }

  const headers = rawValues[0] || [];
  const rows = rawValues.slice(1);
  return { headers, rows };
}

/**
 * Lists user's spreadsheets from Google Drive.
 */
export async function listUserSpreadsheets(accessToken: string): Promise<GoogleSheetInfo[]> {
  if (!accessToken) return [];

  const query = encodeURIComponent("mimeType='application/vnd.google-apps.spreadsheet' and trashed=false");
  const url = `https://www.googleapis.com/drive/v3/files?q=${query}&orderBy=modifiedTime%20desc&pageSize=20&fields=files(id,name,modifiedTime,webViewLink)`;

  const res = await fetch(url, {
    headers: {
      Authorization: `Bearer ${accessToken}`,
    },
  });

  if (!res.ok) {
    console.warn('Failed to list user spreadsheets:', res.status);
    return [];
  }

  const data = await res.json();
  return (data.files || []).map((f: any) => ({
    id: f.id,
    name: f.name,
    modifiedTime: f.modifiedTime,
    webViewLink: f.webViewLink,
  }));
}

// ==========================================
// 2. GOOGLE DRIVE APIS
// ==========================================

/**
 * Uploads a file (evidence photo, PDF report, or JSON backup) directly to Google Drive.
 */
export async function uploadFileToGoogleDrive(
  fileContent: Blob | string,
  fileName: string,
  mimeType: string,
  accessToken: string,
  description = 'Uploaded from DCC TA SLoc Accuracy & Stock Opname Hub'
): Promise<GoogleDriveFile> {
  if (!accessToken) {
    throw new Error('Access token is required. Please sign in with Google first.');
  }

  const metadata = {
    name: fileName,
    mimeType: mimeType,
    description: description,
  };

  const boundary = '-------314159265358979323846';
  const delimiter = `\r\n--${boundary}\r\n`;
  const closeDelimiter = `\r\n--${boundary}--`;

  let body: BodyInit;

  if (typeof fileContent === 'string') {
    body =
      delimiter +
      'Content-Type: application/json; charset=UTF-8\r\n\r\n' +
      JSON.stringify(metadata) +
      delimiter +
      `Content-Type: ${mimeType}\r\n\r\n` +
      fileContent +
      closeDelimiter;
  } else {
    // For binary blob
    const metadataBlob = new Blob([JSON.stringify(metadata)], { type: 'application/json' });
    const formData = new FormData();
    formData.append('metadata', metadataBlob);
    formData.append('file', fileContent, fileName);

    const uploadRes = await fetch(
      'https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart&fields=id,name,mimeType,size,modifiedTime,webViewLink',
      {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${accessToken}`,
        },
        body: formData,
      }
    );

    if (!uploadRes.ok) {
      const err = await uploadRes.text();
      throw new Error(`Failed to upload to Google Drive: ${uploadRes.status} ${err}`);
    }

    return await uploadRes.json();
  }

  const uploadRes = await fetch(
    'https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart&fields=id,name,mimeType,size,modifiedTime,webViewLink',
    {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${accessToken}`,
        'Content-Type': `multipart/related; boundary=${boundary}`,
      },
      body,
    }
  );

  if (!uploadRes.ok) {
    const err = await uploadRes.text();
    throw new Error(`Failed to upload to Google Drive: ${uploadRes.status} ${err}`);
  }

  return await uploadRes.json();
}

/**
 * Lists opname documents and backup files stored on Google Drive.
 */
export async function listDriveOpnameFiles(accessToken: string): Promise<GoogleDriveFile[]> {
  if (!accessToken) return [];

  const query = encodeURIComponent(
    "(name contains 'DCC_TA' or name contains 'Opname' or name contains 'SLoc') and trashed=false"
  );
  const url = `https://www.googleapis.com/drive/v3/files?q=${query}&orderBy=modifiedTime%20desc&pageSize=20&fields=files(id,name,mimeType,size,modifiedTime,webViewLink)`;

  const res = await fetch(url, {
    headers: {
      Authorization: `Bearer ${accessToken}`,
    },
  });

  if (!res.ok) {
    console.warn('Failed to list drive files:', res.status);
    return [];
  }

  const data = await res.json();
  return data.files || [];
}

// ==========================================
// 3. GOOGLE TASKS APIS
// ==========================================

/**
 * Gets or creates the primary task list for Opname Discrepancies.
 */
export async function getOrCreateOpnameTaskList(
  accessToken: string,
  listTitle = 'DCC TA - Opname Discrepancies (LDP / LBH)'
): Promise<GoogleTaskList> {
  if (!accessToken) {
    throw new Error('Access token is required. Please sign in with Google first.');
  }

  // 1. Fetch current task lists
  const res = await fetch('https://tasks.googleapis.com/tasks/v1/users/@me/lists', {
    headers: {
      Authorization: `Bearer ${accessToken}`,
    },
  });

  if (!res.ok) {
    const err = await res.text();
    throw new Error(`Failed to fetch Google Tasks lists: ${res.status} ${err}`);
  }

  const data = await res.json();
  const existing = (data.items || []).find((l: any) => l.title === listTitle);
  if (existing) {
    return existing;
  }

  // 2. Create list if not found
  const createRes = await fetch('https://tasks.googleapis.com/tasks/v1/users/@me/lists', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${accessToken}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({ title: listTitle }),
  });

  if (!createRes.ok) {
    const err = await createRes.text();
    throw new Error(`Failed to create Google Tasks list: ${createRes.status} ${err}`);
  }

  return await createRes.json();
}

/**
 * Creates a single item in Google Tasks.
 */
export async function createGoogleTaskItem(
  taskListId: string,
  task: GoogleTaskItem,
  accessToken: string
): Promise<GoogleTaskItem> {
  if (!accessToken) {
    throw new Error('Access token is required.');
  }

  const res = await fetch(`https://tasks.googleapis.com/tasks/v1/lists/${taskListId}/tasks`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${accessToken}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      title: task.title,
      notes: task.notes || '',
      due: task.due,
      status: task.status || 'needsAction',
    }),
  });

  if (!res.ok) {
    const err = await res.text();
    throw new Error(`Failed to create task in Google Tasks: ${res.status} ${err}`);
  }

  return await res.json();
}

/**
 * Lists all tasks inside a specific Google Tasks list.
 */
export async function listGoogleTasks(taskListId: string, accessToken: string): Promise<GoogleTaskItem[]> {
  if (!accessToken || !taskListId) return [];

  const res = await fetch(`https://tasks.googleapis.com/tasks/v1/lists/${taskListId}/tasks?showCompleted=true`, {
    headers: {
      Authorization: `Bearer ${accessToken}`,
    },
  });

  if (!res.ok) {
    console.warn('Failed to list tasks:', res.status);
    return [];
  }

  const data = await res.json();
  return (data.items || []).map((t: any) => ({
    id: t.id,
    title: t.title,
    notes: t.notes,
    status: t.status,
    due: t.due,
    updated: t.updated,
  }));
}
