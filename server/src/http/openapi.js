const JSON_CONTENT_TYPE = 'application/json'

const ref = name => ({ $ref: `#/components/schemas/${name}` })

function jsonContent(schema, example) {
  const resolvedExample =
    example === undefined ? createSchemaExample(schema) : example

  return {
    content: {
      [JSON_CONTENT_TYPE]: {
        schema,
        ...(resolvedExample === undefined ? {} : { example: resolvedExample }),
      },
    },
  }
}

function jsonRequest(schema, example) {
  return {
    required: true,
    ...jsonContent(schema, example),
  }
}

function jsonResponse(description, schema, example) {
  return {
    description,
    ...jsonContent(schema, example),
  }
}

const errorResponse = description =>
  jsonResponse(description, ref('ErrorResponse'))

function responses(success, errorStatuses = [400, 401, 403, 500]) {
  const result = { ...success }
  for (const status of errorStatuses) {
    result[status] = errorResponse(
      {
        400: 'Invalid request',
        401: 'Authentication required or invalid',
        403: 'Request is not allowed for this identity or access mode',
        404: 'Requested resource was not found',
        409: 'Request conflicts with current state',
        413: 'Payload exceeds the configured limit',
        422: 'Content does not match its CID',
        500: 'Daemon operation failed',
      }[status] || 'Request failed'
    )
  }
  return result
}

function pathParameter(name, description) {
  return {
    name,
    in: 'path',
    required: true,
    description,
    schema: { type: 'string' },
  }
}

function queryParameter(name, schema, description) {
  return {
    name,
    in: 'query',
    required: false,
    description,
    schema,
  }
}

function operation({
  tag,
  operationId,
  summary,
  description = '',
  sideEffect = 'none',
  confirmation = false,
  security,
  parameters,
  requestBody,
  responses: operationResponses,
}) {
  const sideEffectDescription =
    sideEffect === 'none'
      ? ''
      : sideEffect === 'dangerous'
        ? 'Side effect: this operation can remove, overwrite, or significantly reconfigure local state.'
        : 'Side effect: this operation changes local daemon or user state.'

  return {
    tags: [tag],
    operationId,
    summary,
    description: [description, sideEffectDescription]
      .filter(Boolean)
      .join('\n\n'),
    'x-mostbox-side-effect': sideEffect,
    ...(confirmation ? { 'x-mostbox-confirmation': true } : {}),
    security: security || [],
    ...(parameters ? { parameters } : {}),
    ...(requestBody ? { requestBody } : {}),
    responses: operationResponses,
  }
}

const signedSecurity = [{ MostBoxSignature: [] }]
const localAdminSecurity = [{ MostBoxSignature: [] }, {}]

const successSchema = {
  type: 'object',
  required: ['success'],
  properties: { success: { type: 'boolean' } },
  additionalProperties: true,
}

const cidParameter = pathParameter('cid', 'UnixFS CID v1 content identity.')
const channelNameParameter = pathParameter(
  'name',
  'Channel name, key, or stable channel identifier.'
)

const schemas = {
  ErrorResponse: {
    type: 'object',
    required: ['error'],
    properties: {
      error: { type: 'string' },
      code: { type: 'string' },
      errorCode: { type: 'string' },
      details: { type: 'object', additionalProperties: true },
      requiredScope: { type: 'string' },
    },
    additionalProperties: true,
  },
  SuccessResponse: successSchema,
  AdministrationAccess: {
    type: 'object',
    required: ['mode', 'authorized'],
    properties: {
      mode: { type: 'string', enum: ['loopback', 'lan', 'remote', 'admin'] },
      authorized: { type: 'boolean' },
      passwordRequired: {
        type: 'boolean',
        description: 'Set when the node has an administration password.',
      },
    },
  },
  NodeConfig: {
    type: 'object',
    properties: {
      dataPath: { type: 'string' },
      configuredDataPath: { type: 'string' },
      isDefaultDataPath: { type: 'boolean' },
      host: { type: 'string' },
      currentHost: { type: 'string' },
      port: { type: 'integer', minimum: 1, maximum: 65535 },
      currentPort: { type: 'integer', minimum: 1, maximum: 65535 },
      capacityBytes: { type: 'integer', minimum: 0 },
      maxFileSizeBytes: { type: 'integer', minimum: 0 },
      remoteInvites: { type: 'array', items: { type: 'string' } },
      remoteInviteCount: { type: 'integer', minimum: 0 },
      remoteInviteConfigured: { type: 'boolean' },
      relayConfigured: { type: 'boolean' },
      relayPublicKey: { type: 'string', pattern: '^[0-9a-fA-F]{64}$' },
      bootstrap: {
        type: 'array',
        items: { type: 'string' },
        description:
          'DHT bootstrap nodes from config.json node.bootstrap (`host:port` or `ip@host:port`). Empty means the upstream default.',
      },
    },
    additionalProperties: true,
  },
  NodeConfigUpdate: {
    type: 'object',
    properties: {
      dataPath: { type: 'string' },
      resetStorage: { type: 'boolean' },
      host: { type: 'string' },
      port: { type: 'integer', minimum: 1, maximum: 65535 },
      capacityBytes: { type: 'integer', minimum: 0 },
      maxFileSizeBytes: { type: 'integer', minimum: 0 },
      remoteInvites: { type: 'array', items: { type: 'string' } },
      relayPublicKey: { type: 'string', pattern: '^[0-9a-fA-F]{64}$' },
      bootstrap: {
        type: 'array',
        items: { type: 'string' },
        description:
          'DHT bootstrap nodes (`host:port` or `ip@host:port`); invalid entries are dropped, empty uses the upstream default. Applies after restart.',
      },
    },
    additionalProperties: false,
  },
  NodePolicy: {
    type: 'object',
    required: ['maxFileSizeBytes'],
    properties: { maxFileSizeBytes: { type: 'integer', minimum: 0 } },
  },
  StoragePolicyDecision: {
    type: 'object',
    required: ['accepted', 'reasons', 'policy'],
    properties: {
      accepted: { type: 'boolean' },
      reasons: { type: 'array', items: { type: 'string' } },
      policy: ref('NodeConfig'),
    },
  },
  NodeHolding: {
    type: 'object',
    required: ['cid', 'fileName', 'size'],
    properties: {
      cid: { type: 'string' },
      fileName: { type: 'string' },
      size: { type: 'integer', minimum: 0 },
      topic: {
        type: 'string',
        description: 'Hex CID digest topic joined for seeding.',
      },
      driveName: { type: 'string' },
      source: { type: 'string' },
      link: { type: 'string' },
      joined: { type: 'boolean' },
      seedStatus: {
        type: 'string',
        enum: ['queued', 'joining', 'active', 'paused', 'error'],
      },
      seedError: { type: 'string' },
      seedStatusUpdatedAt: { type: 'string', format: 'date-time' },
      peerCount: { type: 'integer', minimum: 0 },
      lastServedAt: {
        type: 'string',
        format: 'date-time',
        nullable: true,
      },
      totalServedBytes: { type: 'integer', minimum: 0 },
      updatedAt: { type: 'string', format: 'date-time' },
    },
    additionalProperties: true,
  },
  NodeHoldingCreateRequest: {
    type: 'object',
    required: ['cid', 'fileName', 'size'],
    properties: {
      cid: { type: 'string' },
      fileName: { type: 'string' },
      size: { type: 'integer', minimum: 0 },
      driveName: { type: 'string' },
    },
  },
  NodeLog: {
    type: 'object',
    required: ['id', 'ts', 'level', 'event', 'message'],
    properties: {
      id: { type: 'string' },
      ts: { type: 'string', format: 'date-time' },
      level: { type: 'string' },
      event: { type: 'string' },
      message: { type: 'string' },
      data: { type: 'object', additionalProperties: true },
    },
  },
  NodeStatus: {
    type: 'object',
    required: [
      'status',
      'version',
      'nodeId',
      'capacity',
      'network',
      'holdings',
    ],
    properties: {
      status: { type: 'string' },
      version: { type: 'string' },
      uptimeSeconds: { type: 'integer', minimum: 0 },
      nodeId: { type: 'string' },
      host: { type: 'string' },
      port: { type: 'integer' },
      dataPath: { type: 'string' },
      config: ref('NodeConfig'),
      policy: ref('NodePolicy'),
      capacity: { type: 'object', additionalProperties: true },
      storage: { type: 'object', additionalProperties: true },
      network: {
        type: 'object',
        properties: {
          paths: {
            type: 'object',
            description:
              'Live connections by path as this node sees them: open, lan, holepunch, direct, relay, unknown (docs/connection-path-design.md).',
            additionalProperties: { type: 'integer', minimum: 0 },
          },
        },
        additionalProperties: true,
      },
      holdings: { type: 'array', items: ref('NodeHolding') },
    },
  },
  QuickSendItem: {
    type: 'object',
    required: ['id', 'type', 'from', 'sentAt', 'deviceId', 'mine'],
    properties: {
      id: { type: 'string', pattern: '^[0-9a-f]{32}$' },
      type: { type: 'string', enum: ['text', 'file'] },
      text: { type: 'string', maxLength: 4000 },
      cid: { type: 'string' },
      fileName: { type: 'string' },
      size: { type: 'integer', minimum: 0 },
      from: {
        type: 'object',
        required: ['platform'],
        properties: {
          platform: {
            type: 'string',
            enum: ['android', 'ios', 'windows', 'macos', 'linux', 'web'],
          },
        },
      },
      sentAt: { type: 'integer' },
      deviceId: { type: 'string' },
      mine: { type: 'boolean' },
      localAvailable: { type: 'boolean' },
      receiving: { type: 'boolean' },
    },
  },
  QuickSendPageResponse: {
    allOf: [
      successSchema,
      {
        type: 'object',
        required: ['items', 'nextBefore'],
        properties: {
          items: { type: 'array', items: ref('QuickSendItem') },
          nextBefore: { type: ['string', 'null'] },
        },
      },
    ],
  },
  QuickSendRequest: {
    type: 'object',
    description:
      'Either text, or the CID of a file this account published on this node.',
    properties: {
      text: { type: 'string', maxLength: 4000 },
      cid: { type: 'string' },
    },
  },
  QuickSendResponse: {
    allOf: [
      successSchema,
      {
        type: 'object',
        required: ['item'],
        properties: { item: ref('QuickSendItem') },
      },
    ],
  },
  GomokuGame: {
    type: 'object',
    required: [
      'cells',
      'turn',
      'myColor',
      'lastMove',
      'moves',
      'winLine',
      'result',
    ],
    properties: {
      cells: {
        type: 'array',
        minItems: 225,
        maxItems: 225,
        description:
          '0 empty, 1 black, 2 white, 3 blocked; index row * 15 + column',
        items: { type: 'integer', enum: [0, 1, 2, 3] },
      },
      turn: {
        oneOf: [{ type: 'string', enum: ['black', 'white'] }, { type: 'null' }],
      },
      myColor: { type: 'string', enum: ['black', 'white'] },
      lastMove: {
        oneOf: [
          { type: 'integer', minimum: 0, maximum: 224 },
          { type: 'null' },
        ],
      },
      moves: { type: 'integer', minimum: 0 },
      winLine: {
        oneOf: [
          {
            type: 'array',
            minItems: 5,
            items: { type: 'integer', minimum: 0, maximum: 224 },
          },
          { type: 'null' },
        ],
      },
      result: {
        oneOf: [
          { type: 'string', enum: ['win', 'lose', 'draw'] },
          { type: 'null' },
        ],
      },
    },
  },
  GomokuModeRequest: {
    type: 'object',
    properties: {
      mode: {
        type: 'string',
        enum: ['normal', 'opening', 'blocked'],
        description: 'Leave out to keep the current mode',
      },
    },
  },
  GomokuState: {
    type: 'object',
    required: ['status', 'mode', 'endReason', 'lobbyPeers', 'messages', 'game'],
    properties: {
      status: {
        type: 'string',
        enum: ['idle', 'searching', 'matched', 'ended'],
      },
      mode: { type: 'string', enum: ['normal', 'opening', 'blocked'] },
      endReason: {
        oneOf: [
          {
            type: 'string',
            enum: ['left', 'disconnected', 'invalid', 'blocked'],
          },
          { type: 'null' },
        ],
      },
      lobbyPeers: { type: 'integer', minimum: 0 },
      messages: {
        type: 'array',
        items: {
          type: 'object',
          required: ['from', 'seq', 'text', 'at'],
          properties: {
            from: { type: 'string', enum: ['me', 'opponent'] },
            seq: { type: 'integer', minimum: 1 },
            text: { type: 'string' },
            at: { type: 'integer' },
          },
        },
      },
      game: { oneOf: [ref('GomokuGame'), { type: 'null' }] },
    },
  },
  GomokuResponse: {
    allOf: [
      successSchema,
      {
        type: 'object',
        required: ['gomoku'],
        properties: { gomoku: ref('GomokuState') },
      },
    ],
  },
  GomokuMoveRequest: {
    type: 'object',
    required: ['cell'],
    properties: { cell: { type: 'integer', minimum: 0, maximum: 224 } },
  },
  GomokuMessageRequest: {
    type: 'object',
    required: ['text'],
    properties: { text: { type: 'string', minLength: 1 } },
  },
  GomokuMessageResponse: {
    allOf: [
      successSchema,
      {
        type: 'object',
        required: ['message'],
        properties: {
          message: {
            type: 'object',
            required: ['seq'],
            properties: { seq: { type: 'integer', minimum: 1 } },
          },
        },
      },
    ],
  },
  PublishedFile: {
    type: 'object',
    required: ['cid', 'fileName'],
    properties: {
      cid: { type: 'string' },
      fileName: { type: 'string' },
      size: { type: 'integer', minimum: 0 },
      link: { type: 'string' },
      path: { type: 'string' },
      kind: { type: 'string', enum: ['file', 'collection'] },
      folderShare: { type: 'boolean' },
      source: { type: 'string', enum: ['published', 'downloaded'] },
      starred: { type: 'boolean' },
      localAvailable: { type: 'boolean' },
      seedStatus: { type: 'string' },
      joined: { type: 'boolean' },
      peerCount: { type: 'integer', minimum: 0 },
      createdAt: { type: 'string', format: 'date-time' },
    },
    additionalProperties: true,
  },
  PublishResult: {
    type: 'object',
    required: ['success', 'cid'],
    properties: {
      success: { type: 'boolean' },
      cid: { type: 'string' },
      fileName: { type: 'string' },
      size: { type: 'integer', minimum: 0 },
      link: { type: 'string' },
      taskId: { type: 'string' },
    },
    additionalProperties: true,
  },
  CollectionItem: {
    type: 'object',
    required: ['path', 'cid'],
    properties: {
      path: { type: 'string' },
      cid: { type: 'string' },
      size: { type: 'integer', minimum: 0 },
      localAvailable: { type: 'boolean' },
      alreadyExists: { type: 'boolean' },
    },
    additionalProperties: true,
  },
  Collection: {
    type: 'object',
    required: ['cid', 'files'],
    properties: {
      cid: { type: 'string' },
      fileName: { type: 'string' },
      fileCount: { type: 'integer', minimum: 0 },
      size: { type: 'integer', minimum: 0 },
      files: { type: 'array', items: ref('CollectionItem') },
    },
    additionalProperties: true,
  },
  DownloadCheckRequest: {
    type: 'object',
    required: ['link'],
    properties: {
      link: { type: 'string', minLength: 1, maxLength: 4096 },
      timeout: { type: 'integer', minimum: 100, maximum: 30000 },
    },
  },
  DownloadRequest: {
    type: 'object',
    required: ['link'],
    properties: {
      link: { type: 'string', minLength: 1, maxLength: 4096 },
      selectedPaths: {
        type: 'array',
        maxItems: 500,
        items: { type: 'string' },
      },
      background: { type: 'boolean' },
      renameOnConflict: {
        type: 'boolean',
        description:
          'Keep the file under the first free "name (n).ext" when the library already has other content under its name (quick send).',
      },
    },
  },
  DownloadTask: {
    type: 'object',
    required: ['taskId'],
    properties: {
      taskId: { type: 'string' },
      cid: { type: 'string' },
      fileName: { type: 'string' },
      kind: { type: 'string' },
      status: { type: 'string' },
      progress: { type: 'number', minimum: 0, maximum: 1 },
      totalFiles: { type: 'integer', minimum: 0 },
    },
    additionalProperties: true,
  },
  DownloadResult: {
    allOf: [
      successSchema,
      {
        type: 'object',
        properties: {
          taskId: { type: 'string' },
          cid: { type: 'string' },
          fileName: { type: 'string' },
          kind: { type: 'string' },
          fileCount: { type: 'integer', minimum: 0 },
        },
        additionalProperties: true,
      },
    ],
  },
  CacheRequest: {
    type: 'object',
    properties: {
      timeout: { type: 'integer', minimum: 100 },
      taskId: { type: 'string' },
    },
  },
  PullRequest: {
    type: 'object',
    required: ['cid'],
    properties: {
      cid: { type: 'string' },
      fileName: { type: 'string' },
      timeout: { type: 'integer', minimum: 100 },
      taskId: { type: 'string' },
    },
    additionalProperties: true,
  },
  UserProfile: {
    type: 'object',
    properties: {
      displayName: { type: 'string' },
      avatar: { type: 'string' },
      tag: { $ref: '#/components/schemas/MemberTag' },
      updatedAt: { type: 'number' },
    },
    additionalProperties: true,
  },
  AccountSyncStatus: {
    type: 'object',
    required: ['registered'],
    properties: {
      registered: { type: 'boolean' },
      topic: { type: 'string' },
      deviceId: { type: 'string' },
      writerCores: { type: 'integer', minimum: 0 },
      devices: {
        type: 'integer',
        minimum: 0,
        description:
          'This device plus the devices of the account heard from in the last 30 days.',
      },
      entries: { type: 'integer', minimum: 0 },
      keepAllFiles: {
        type: 'boolean',
        description:
          'This node downloads and seeds every file in the account file list.',
      },
      missingFiles: {
        type: 'integer',
        minimum: 0,
        description: 'Files in the account list without content on this node.',
      },
    },
  },
  AccountSyncRegistration: {
    type: 'object',
    required: ['syncKey'],
    properties: {
      syncKey: {
        type: 'string',
        pattern: '^0x[0-9a-f]{64}$',
        description:
          'Sub-key derived from the account seed. It cannot be used to sign requests or recover the seed.',
      },
      keepAllFiles: {
        type: 'boolean',
        description:
          'Turns on or off keeping a copy of every account file on this node. Left out, the setting is unchanged.',
      },
    },
  },
  ChannelMention: {
    type: 'object',
    required: ['address', 'label', 'start', 'end'],
    properties: {
      address: { type: 'string', description: 'Lowercase wallet address.' },
      label: { type: 'string' },
      start: { type: 'integer', minimum: 0 },
      end: { type: 'integer', minimum: 1 },
    },
  },
  LocalizedTag: {
    type: 'object',
    additionalProperties: { type: 'string' },
    properties: { default: { type: 'string' } },
  },
  LocalizedTagInput: {
    oneOf: [ref('LocalizedTag'), { type: 'string' }],
  },
  MemberTag: {
    oneOf: [ref('LocalizedTag'), { type: 'null' }],
  },
  MemberTagInput: {
    oneOf: [ref('LocalizedTagInput'), { type: 'null' }],
  },
  Channel: {
    type: 'object',
    required: ['name', 'channelKey'],
    properties: {
      name: { type: 'string' },
      channelId: { type: 'string' },
      channelKey: { type: 'string' },
      key: { type: 'string' },
      coreKey: { type: 'string' },
      localWriterCoreKey: { type: 'string' },
      writerCoreKeys: { type: 'array', items: { type: 'string' } },
      createdAt: { type: 'string' },
      lastMessageAt: { type: 'string' },
      type: { type: 'string' },
      peerCount: { type: 'number' },
      remark: { type: 'string' },
      pinned: { type: 'boolean' },
      folded: {
        type: 'boolean',
        description:
          'Manual fold preference of the current user; absent means automatic',
      },
    },
    additionalProperties: true,
  },
  ChannelAttachment: {
    type: 'object',
    required: ['kind', 'cid', 'fileName', 'link'],
    properties: {
      kind: {
        type: 'string',
        enum: ['image', 'video', 'audio', 'text', 'file'],
      },
      cid: { type: 'string' },
      fileName: { type: 'string' },
      link: { type: 'string' },
      mimeType: { type: 'string' },
      size: { type: 'integer', minimum: 0 },
    },
  },
  ChannelMessage: {
    type: 'object',
    required: ['type', 'author', 'authorName', 'content', 'timestamp'],
    properties: {
      id: { type: 'string' },
      type: { type: 'string', enum: ['message', 'system'] },
      event: { type: 'string' },
      author: { type: 'string' },
      authorName: { type: 'string' },
      avatar: { type: 'string' },
      content: { type: 'string' },
      authorTag: ref('LocalizedTag'),
      timestamp: { type: 'number' },
      clientMessageId: { type: 'string', format: 'uuid' },
      mentions: { type: 'array', maxItems: 20, items: ref('ChannelMention') },
      attachment: ref('ChannelAttachment'),
    },
    additionalProperties: true,
  },
  ChannelHistoryPage: {
    type: 'object',
    required: ['messages', 'nextCursor'],
    properties: {
      messages: { type: 'array', items: ref('ChannelMessage') },
      nextCursor: { oneOf: [{ type: 'string' }, { type: 'null' }] },
    },
  },
  ChannelMemberProfile: {
    type: 'object',
    required: ['address', 'displayName'],
    properties: {
      address: { type: 'string' },
      displayName: { type: 'string' },
      avatar: { type: 'string' },
      tag: ref('MemberTag'),
      profileUpdatedAt: { type: 'number' },
      joinedAt: { type: 'string' },
    },
  },
  ChannelPresence: {
    type: 'object',
    required: ['channel', 'address', 'lastSeen', 'online'],
    properties: {
      channel: { type: 'string' },
      channelKey: { type: 'string' },
      channelId: { type: 'string' },
      address: { type: 'string' },
      displayName: { type: 'string' },
      avatar: { type: 'string' },
      lastSeen: { type: 'number' },
      online: { type: 'boolean' },
    },
  },
  ChannelCreateRequest: {
    type: 'object',
    required: ['name'],
    properties: {
      name: { type: 'string' },
      type: { type: 'string' },
      displayName: { type: 'string' },
      avatar: { type: 'string' },
      tag: ref('MemberTagInput'),
    },
  },
  ChannelLeaveRequest: {
    type: 'object',
    properties: {
      channelKey: { type: 'string' },
      name: { type: 'string' },
    },
    anyOf: [{ required: ['channelKey'] }, { required: ['name'] }],
  },
  ChannelMessageRequest: {
    type: 'object',
    required: ['signed'],
    properties: {
      signed: {
        type: 'object',
        description:
          'A message body signed by the client device key (docs/protocol/v2/signatures.md §4). The node verifies it and never edits the body.',
        required: ['body', 'device', 'cert', 'sig'],
        properties: {
          body: {
            type: 'object',
            required: [
              'kind',
              'channelId',
              'author',
              'id',
              'createdAt',
              'content',
            ],
            properties: {
              kind: { const: 'message' },
              channelId: { type: 'string', pattern: '^[0-9a-f]{64}$' },
              author: { type: 'string', pattern: '^0x[0-9a-f]{40}$' },
              id: { type: 'string', format: 'uuid' },
              createdAt: { type: 'integer', minimum: 0 },
              content: { type: 'string', maxLength: 10000 },
              authorName: { type: 'string', maxLength: 50 },
              avatar: { type: 'string' },
              authorTag: ref('LocalizedTagInput'),
              mentions: {
                type: 'array',
                maxItems: 20,
                items: ref('ChannelMention'),
              },
              attachment: ref('ChannelAttachment'),
            },
          },
          device: { type: 'string', pattern: '^[0-9a-f]{64}$' },
          cert: { type: 'string' },
          sig: { type: 'string' },
        },
      },
    },
  },
  ChannelMemberProfileRequest: {
    type: 'object',
    required: ['signed'],
    properties: {
      signed: {
        type: 'object',
        description:
          'A profile body signed by the client device key (docs/protocol/v2/signatures.md §4.2). Absent fields stay unchanged; tag null clears the tag. The newest createdAt wins.',
        required: ['body', 'device', 'cert', 'sig'],
        properties: {
          body: {
            type: 'object',
            required: ['kind', 'channelId', 'author', 'id', 'createdAt'],
            properties: {
              kind: { const: 'profile' },
              channelId: { type: 'string', pattern: '^[0-9a-f]{64}$' },
              author: { type: 'string', pattern: '^0x[0-9a-f]{40}$' },
              id: { type: 'string', format: 'uuid' },
              createdAt: { type: 'integer', minimum: 0 },
              displayName: { type: 'string', maxLength: 50 },
              avatar: { type: 'string' },
              tag: ref('MemberTagInput'),
            },
          },
          device: { type: 'string', pattern: '^[0-9a-f]{64}$' },
          cert: { type: 'string' },
          sig: { type: 'string' },
        },
      },
    },
  },
  ChannelRemarkRequest: {
    type: 'object',
    required: ['remark'],
    properties: { remark: { type: 'string' } },
  },
  ChannelPinRequest: {
    type: 'object',
    required: ['pinned'],
    properties: { pinned: { type: 'boolean' } },
  },
  ChannelFoldRequest: {
    type: 'object',
    required: ['folded'],
    properties: { folded: { type: 'boolean' } },
  },
}

function createSchemaExample(schema, seenRefs = new Set(), propertyName = '') {
  if (!schema || typeof schema !== 'object') return undefined
  if (schema.example !== undefined) return schema.example
  if (schema.const !== undefined) return schema.const
  if (schema.default !== undefined) return schema.default
  if (Array.isArray(schema.enum) && schema.enum.length > 0)
    return schema.enum[0]

  if (schema.$ref) {
    const name = schema.$ref.split('/').at(-1)
    if (!name || seenRefs.has(name) || !schemas[name]) return {}
    return createSchemaExample(
      schemas[name],
      new Set([...seenRefs, name]),
      propertyName
    )
  }

  if (Array.isArray(schema.allOf)) {
    return schema.allOf.reduce((example, item) => {
      const next = createSchemaExample(item, seenRefs, propertyName)
      return next && typeof next === 'object' && !Array.isArray(next)
        ? { ...example, ...next }
        : example
    }, {})
  }

  const type = Array.isArray(schema.type)
    ? schema.type.find(value => value !== 'null')
    : schema.type

  if (type === 'object' || schema.properties) {
    const properties = Object.entries(schema.properties || {})
    const required = new Set(schema.required || [])
    const selected = required.size
      ? properties.filter(([name]) => required.has(name))
      : properties.slice(0, 3)
    return Object.fromEntries(
      selected.map(([name, value]) => [
        name,
        createSchemaExample(value, seenRefs, name),
      ])
    )
  }

  const alternative = schema.oneOf?.[0] || schema.anyOf?.[0]
  if (alternative) {
    return createSchemaExample(alternative, seenRefs, propertyName)
  }

  if (type === 'array') {
    return [createSchemaExample(schema.items, seenRefs, propertyName)]
  }
  if (type === 'boolean') return true
  if (type === 'integer' || type === 'number') return schema.minimum ?? 0
  if (type !== 'string') return undefined

  if (schema.format === 'binary') return '<binary>'
  if (schema.format === 'date-time') return '2026-08-01T00:00:00.000Z'
  if (schema.format === 'uuid') return '123e4567-e89b-12d3-a456-426614174000'
  if (/cid/i.test(propertyName)) {
    return 'bafkreihdwdcefgh4dqkjv67uzcmw7ojee6xedzdetojuzjevtenxquvyku'
  }
  if (/url/i.test(propertyName)) return 'http://localhost:1976'
  if (/address/i.test(propertyName)) {
    return '0x0000000000000000000000000000000000000000'
  }
  if (/path|filename/i.test(propertyName)) return 'example.txt'
  if (/token/i.test(propertyName)) return 'mostbox_token'
  if (/name/i.test(propertyName)) return 'example'
  return 'string'
}

export function createOpenApiSpec({
  serverUrl = 'http://localhost:1976',
  version = '0.0.0',
} = {}) {
  return {
    openapi: '3.1.0',
    info: {
      title: 'MostBox Node Daemon API',
      version,
      description:
        'HTTP control surface for a MostBox node. User routes use a per-request MostBox signature. Remote nodes additionally require x-mostbox-invite.',
    },
    servers: [{ url: String(serverUrl).replace(/\/+$/, '') }],
    tags: [
      { name: 'Administration', description: 'Local node administration.' },
      {
        name: 'Node',
        description: 'Node status, configuration, policy, and diagnostics.',
      },
      {
        name: 'Seeding',
        description: 'Complete local replicas and direct P2P pulls.',
      },
      { name: 'Files', description: 'Published files and UnixFS collections.' },
      {
        name: 'Downloads',
        description: 'CID availability, downloads, and file reads.',
      },
      {
        name: 'Users',
        description: 'Signed-in user profile and backup metadata.',
      },
      {
        name: 'Channels',
        description: 'P2P chat channels and member presence.',
      },
    ],
    components: {
      securitySchemes: {
        MostBoxSignature: {
          type: 'apiKey',
          in: 'header',
          name: 'Authorization',
          description:
            'Per-request value: device-cert,timestamp,signature. The documentation page generates it from the signed-in MostBox identity.',
        },
        RemoteInvite: {
          type: 'apiKey',
          in: 'header',
          name: 'x-mostbox-invite',
          description:
            'Required in addition to user authentication for a configured remote node.',
        },
        AdminSession: {
          type: 'apiKey',
          in: 'header',
          name: 'x-mostbox-admin',
          description:
            'Session token from POST /api/admin/login. Only for nodes started with MOSTBOX_ADMIN_PASSWORD, where administration needs it from every address.',
        },
      },
      schemas,
    },
    paths: {
      '/api/admin/access': {
        get: operation({
          tag: 'Administration',
          operationId: 'getAdministrationAccess',
          summary: 'Read node administration access state',
          description:
            'Node administration is available to loopback requests only, or to an administration session when the node has a password.',
          responses: responses(
            {
              200: jsonResponse(
                'Administration access state',
                ref('AdministrationAccess')
              ),
            },
            [403]
          ),
        }),
      },
      '/api/admin/login': {
        post: operation({
          tag: 'Administration',
          operationId: 'createAdministrationSession',
          summary: 'Sign in with the administration password',
          description:
            'Only on nodes started with MOSTBOX_ADMIN_PASSWORD; others answer 404. The session lasts 12 hours or until the node restarts. After 5 wrong passwords an address waits one minute.',
          requestBody: jsonRequest(
            {
              type: 'object',
              required: ['password'],
              properties: { password: { type: 'string', format: 'password' } },
            },
            { password: 'your-admin-password' }
          ),
          responses: responses(
            {
              200: jsonResponse('Administration session', {
                type: 'object',
                required: ['token', 'expiresAt', 'invite'],
                properties: {
                  token: { type: 'string' },
                  expiresAt: { type: 'integer' },
                  invite: { type: 'string' },
                },
              }),
            },
            [401, 403, 404, 429]
          ),
        }),
        delete: operation({
          tag: 'Administration',
          operationId: 'deleteAdministrationSession',
          summary: 'End the administration session',
          responses: responses(
            { 200: jsonResponse('Session ended', ref('SuccessResponse')) },
            [401, 403]
          ),
        }),
      },
      '/api/node/status': {
        get: operation({
          tag: 'Node',
          operationId: 'getNodeStatus',
          summary: 'Get node daemon status',
          responses: responses(
            {
              200: jsonResponse('Node status', ref('NodeStatus')),
            },
            [403, 500]
          ),
        }),
      },
      '/api/node/config': {
        get: operation({
          tag: 'Node',
          operationId: 'getNodeConfig',
          summary: 'Get node daemon configuration',
          security: localAdminSecurity,
          responses: responses(
            {
              200: jsonResponse('Node configuration', ref('NodeConfig')),
            },
            [401, 403]
          ),
        }),
        post: operation({
          tag: 'Node',
          operationId: 'updateNodeConfig',
          summary: 'Update node daemon configuration',
          sideEffect: 'dangerous',
          confirmation: true,
          security: localAdminSecurity,
          requestBody: jsonRequest(ref('NodeConfigUpdate')),
          responses: responses(
            {
              200: jsonResponse('Updated node configuration', {
                allOf: [successSchema, ref('NodeConfig')],
              }),
            },
            [400, 401, 403, 500]
          ),
        }),
      },
      '/api/node/policy': {
        get: operation({
          tag: 'Node',
          operationId: 'getNodePolicy',
          summary:
            'Get storage limits (signed remote users or local administrators)',
          security: localAdminSecurity,
          responses: responses(
            {
              200: jsonResponse('Storage limits', ref('NodePolicy')),
            },
            [401, 403]
          ),
        }),
        post: operation({
          tag: 'Node',
          operationId: 'updateNodePolicy',
          summary: 'Update local storage limits',
          sideEffect: 'write',
          security: localAdminSecurity,
          requestBody: jsonRequest(ref('NodePolicy')),
          responses: responses(
            {
              200: jsonResponse('Updated policy', {
                allOf: [successSchema, ref('NodePolicy')],
              }),
            },
            [400, 401, 403, 500]
          ),
        }),
      },
      '/api/node/policy/evaluate': {
        post: operation({
          tag: 'Node',
          operationId: 'evaluateNodePolicy',
          summary: 'Evaluate a file size against storage limits',
          security: localAdminSecurity,
          requestBody: jsonRequest(
            {
              type: 'object',
              properties: {
                size: { type: 'integer', minimum: 0 },
                fileSize: { type: 'integer', minimum: 0 },
              },
            },
            { size: 1048576 }
          ),
          responses: responses(
            {
              200: jsonResponse(
                'Storage limit decision',
                ref('StoragePolicyDecision')
              ),
            },
            [400, 401, 403]
          ),
        }),
      },
      '/api/node/holdings': {
        get: operation({
          tag: 'Seeding',
          operationId: 'listNodeHoldings',
          summary: 'List complete CID replicas held by this node',
          security: localAdminSecurity,
          responses: responses(
            {
              200: jsonResponse('Node holdings', {
                type: 'array',
                items: ref('NodeHolding'),
              }),
            },
            [401, 403, 500]
          ),
        }),
        post: operation({
          tag: 'Seeding',
          operationId: 'createNodeHolding',
          summary: 'Add a held CID replica and join its topic',
          sideEffect: 'write',
          security: localAdminSecurity,
          requestBody: jsonRequest(ref('NodeHoldingCreateRequest')),
          responses: responses(
            {
              200: jsonResponse('Created holding', {
                allOf: [
                  successSchema,
                  {
                    type: 'object',
                    properties: { holding: ref('NodeHolding') },
                  },
                ],
              }),
            },
            [400, 401, 403, 500]
          ),
        }),
      },
      '/api/node/logs': {
        get: operation({
          tag: 'Node',
          operationId: 'listNodeLogs',
          summary: 'Read recent node daemon logs',
          security: localAdminSecurity,
          parameters: [
            queryParameter(
              'limit',
              { type: 'integer', minimum: 1, maximum: 1000, default: 100 },
              'Maximum number of entries.'
            ),
            queryParameter(
              'filter',
              { type: 'string', default: 'all' },
              'Log level or event filter. Common diagnostic filters: join, pull, verify, serve, error.'
            ),
            queryParameter(
              'q',
              { type: 'string' },
              'Case-insensitive text search.'
            ),
          ],
          responses: responses(
            {
              200: jsonResponse('Node logs', {
                type: 'object',
                required: ['logs'],
                properties: {
                  logFile: { type: 'string' },
                  filter: { type: 'string' },
                  query: { type: 'string' },
                  logs: { type: 'array', items: ref('NodeLog') },
                },
              }),
            },
            [401, 403]
          ),
        }),
        delete: operation({
          tag: 'Node',
          operationId: 'clearNodeLogs',
          summary: 'Clear node daemon logs',
          sideEffect: 'dangerous',
          confirmation: true,
          security: localAdminSecurity,
          responses: responses(
            {
              200: jsonResponse('Logs cleared', {
                allOf: [
                  successSchema,
                  {
                    type: 'object',
                    properties: {
                      clearedAt: { type: 'string', format: 'date-time' },
                    },
                  },
                ],
              }),
            },
            [401, 403, 500]
          ),
        }),
      },
      '/api/node/diagnostics': {
        get: operation({
          tag: 'Node',
          operationId: 'getNodeDiagnostics',
          summary: 'Export a node diagnostics snapshot',
          security: localAdminSecurity,
          responses: responses(
            {
              200: jsonResponse('Diagnostics snapshot', {
                type: 'object',
                required: ['generatedAt', 'packageVersion', 'status', 'logs'],
                properties: {
                  generatedAt: { type: 'string', format: 'date-time' },
                  packageVersion: { type: 'string' },
                  platform: { type: 'string' },
                  nodeVersion: { type: 'string' },
                  status: ref('NodeStatus'),
                  logFile: { type: 'string' },
                  logs: { type: 'array', items: ref('NodeLog') },
                },
              }),
            },
            [401, 403, 500]
          ),
        }),
      },
      '/api/p2p/pull': {
        post: operation({
          tag: 'Seeding',
          operationId: 'pullFileByCid',
          summary: 'Pull and retain a full file replica by CID',
          sideEffect: 'write',
          security: signedSecurity,
          requestBody: jsonRequest(ref('PullRequest')),
          responses: responses(
            {
              200: jsonResponse('Pull task result', ref('DownloadResult')),
            },
            [400, 401, 403, 404, 413, 500]
          ),
        }),
      },
      '/api/send': {
        get: operation({
          tag: 'Node',
          operationId: 'listQuickSend',
          summary: 'Read one page of quick send items, oldest first',
          description:
            'Quick send (docs/protocol/v2/chat.md §8.4): text and files between the devices signed in to this account, carried by the account sync log. Needs account sync on this node (409 ACCOUNT_SYNC_REQUIRED otherwise).',
          security: signedSecurity,
          parameters: [
            {
              name: 'before',
              in: 'query',
              required: false,
              description: 'nextBefore of the page after the one to read.',
              schema: { type: 'string' },
            },
            {
              name: 'limit',
              in: 'query',
              required: false,
              description: 'Items per page, 1-100 (default 100).',
              schema: { type: 'integer', minimum: 1, maximum: 100 },
            },
          ],
          responses: responses(
            {
              200: jsonResponse(
                'Quick send items',
                ref('QuickSendPageResponse')
              ),
            },
            [401, 409, 500]
          ),
        }),
        post: operation({
          tag: 'Node',
          operationId: 'sendQuickSend',
          summary: "Send text or a published file to this account's devices",
          description:
            'Quick send (docs/protocol/v2/chat.md §8.4): text and files between the devices signed in to this account, carried by the account sync log. Needs account sync on this node (409 ACCOUNT_SYNC_REQUIRED otherwise).',
          security: signedSecurity,
          sideEffect: 'write',
          requestBody: jsonRequest(ref('QuickSendRequest')),
          responses: responses(
            { 201: jsonResponse('Item sent', ref('QuickSendResponse')) },
            [400, 401, 409, 500]
          ),
        }),
      },
      '/api/send/{id}': {
        delete: operation({
          tag: 'Node',
          operationId: 'deleteQuickSend',
          summary: "Remove an item from every device's quick send list",
          description:
            'Quick send (docs/protocol/v2/chat.md §8.4): text and files between the devices signed in to this account, carried by the account sync log. Needs account sync on this node (409 ACCOUNT_SYNC_REQUIRED otherwise).',
          security: signedSecurity,
          sideEffect: 'write',
          parameters: [pathParameter('id', 'Quick send item id (32 hex).')],
          responses: responses(
            { 200: jsonResponse('Item removed', successSchema) },
            [401, 404, 409, 500]
          ),
        }),
      },
      '/api/games/gomoku': {
        get: operation({
          tag: 'Node',
          operationId: 'getGomoku',
          summary: 'Read the Gomoku match state, board and chat',
          description:
            'Random-match Gomoku (docs/protocol/v2/gomoku.md, draft): one game per signed-in user, kept in memory only. A game not read for 60 s is left.',
          security: signedSecurity,
          responses: responses(
            {
              200: jsonResponse('Gomoku state', ref('GomokuResponse')),
            },
            [401, 500]
          ),
        }),
      },
      '/api/games/gomoku/start': {
        post: operation({
          tag: 'Node',
          operationId: 'startGomoku',
          summary:
            'Enter the Gomoku lobby of a mode with a new random key pair',
          description:
            'Random-match Gomoku (docs/protocol/v2/gomoku.md, draft): one game per signed-in user, kept in memory only. A game not read for 60 s is left.',
          security: signedSecurity,
          sideEffect: 'write',
          requestBody: {
            required: false,
            ...jsonContent(ref('GomokuModeRequest'), { mode: 'blocked' }),
          },
          responses: responses(
            {
              200: jsonResponse('Gomoku state', ref('GomokuResponse')),
            },
            [401, 503, 500]
          ),
        }),
      },
      '/api/games/gomoku/next': {
        post: operation({
          tag: 'Node',
          operationId: 'nextGomoku',
          summary: 'End the current game and look for a new opponent',
          description:
            'Random-match Gomoku (docs/protocol/v2/gomoku.md, draft): one game per signed-in user, kept in memory only. A game not read for 60 s is left.',
          security: signedSecurity,
          sideEffect: 'write',
          requestBody: {
            required: false,
            ...jsonContent(ref('GomokuModeRequest'), { mode: 'blocked' }),
          },
          responses: responses(
            {
              200: jsonResponse('Gomoku state', ref('GomokuResponse')),
            },
            [401, 503, 500]
          ),
        }),
      },
      '/api/games/gomoku/leave': {
        post: operation({
          tag: 'Node',
          operationId: 'leaveGomoku',
          summary: 'Leave the game and the lobby and forget everything',
          description:
            'Random-match Gomoku (docs/protocol/v2/gomoku.md, draft): one game per signed-in user, kept in memory only. A game not read for 60 s is left.',
          security: signedSecurity,
          sideEffect: 'write',
          responses: responses(
            {
              200: jsonResponse('Gomoku state', ref('GomokuResponse')),
            },
            [401, 500]
          ),
        }),
      },
      '/api/games/gomoku/block': {
        post: operation({
          tag: 'Node',
          operationId: 'blockGomoku',
          summary: 'End the game at once and hide the opponent messages',
          description:
            'Random-match Gomoku (docs/protocol/v2/gomoku.md, draft): ends the current game and removes the opponent messages from the state (endReason blocked). Also works on an ended game. Matching is anonymous, so the same person can be matched again later.',
          security: signedSecurity,
          sideEffect: 'write',
          responses: responses(
            {
              200: jsonResponse('Gomoku state', ref('GomokuResponse')),
            },
            [401, 409, 500]
          ),
        }),
      },
      '/api/games/gomoku/moves': {
        post: operation({
          tag: 'Node',
          operationId: 'playGomokuMove',
          summary: 'Place a stone on the board',
          description:
            'Random-match Gomoku (docs/protocol/v2/gomoku.md, draft): one game per signed-in user, kept in memory only. A game not read for 60 s is left.',
          security: signedSecurity,
          sideEffect: 'write',
          requestBody: jsonRequest(ref('GomokuMoveRequest'), { cell: 112 }),
          responses: responses(
            {
              200: jsonResponse('Gomoku state', ref('GomokuResponse')),
            },
            [400, 401, 409, 500]
          ),
        }),
      },
      '/api/games/gomoku/messages': {
        post: operation({
          tag: 'Node',
          operationId: 'sendGomokuMessage',
          summary: 'Send a text message to the opponent',
          description:
            'Random-match Gomoku (docs/protocol/v2/gomoku.md, draft): one game per signed-in user, kept in memory only. A game not read for 60 s is left.',
          security: signedSecurity,
          sideEffect: 'write',
          requestBody: jsonRequest(ref('GomokuMessageRequest'), {
            text: 'hello',
          }),
          responses: responses(
            {
              201: jsonResponse('Message sent', ref('GomokuMessageResponse')),
            },
            [400, 401, 409, 500]
          ),
        }),
      },
      '/api/user/profile': {
        get: operation({
          tag: 'Users',
          operationId: 'getUserProfile',
          summary: 'Read authenticated local profile metadata',
          security: signedSecurity,
          responses: responses(
            {
              200: jsonResponse('Profile metadata', ref('UserProfile')),
            },
            [401, 403, 500]
          ),
        }),
        put: operation({
          tag: 'Users',
          operationId: 'updateUserProfile',
          summary: 'Update authenticated local profile metadata',
          sideEffect: 'write',
          security: signedSecurity,
          requestBody: jsonRequest(ref('UserProfile')),
          responses: responses(
            {
              200: jsonResponse('Profile update result', {
                allOf: [
                  successSchema,
                  {
                    type: 'object',
                    properties: { profile: ref('UserProfile') },
                  },
                ],
              }),
            },
            [400, 401, 403, 500]
          ),
        }),
      },
      '/api/user/sync': {
        get: operation({
          tag: 'Users',
          operationId: 'getAccountSyncStatus',
          summary: 'Read cross-device account sync status',
          security: signedSecurity,
          responses: responses(
            {
              200: jsonResponse(
                'Account sync status',
                ref('AccountSyncStatus'),
                { registered: true, writerCores: 2, devices: 2, entries: 8 }
              ),
            },
            [400, 401, 403, 500]
          ),
        }),
        put: operation({
          tag: 'Users',
          operationId: 'registerAccountSync',
          summary: 'Register the account sync key on this node',
          description:
            "Lets this node sync the account profile, channels and file list with the account's other devices. File content is not synced unless keepAllFiles is on, in which case this node downloads every listed file by CID.",
          sideEffect: 'write',
          security: signedSecurity,
          requestBody: jsonRequest(ref('AccountSyncRegistration'), {
            syncKey: `0x${'0'.repeat(64)}`,
          }),
          responses: responses(
            {
              200: jsonResponse(
                'Account sync registered',
                {
                  allOf: [
                    successSchema,
                    {
                      type: 'object',
                      properties: { status: ref('AccountSyncStatus') },
                    },
                  ],
                },
                { success: true, status: { registered: true } }
              ),
            },
            [400, 401, 403, 500]
          ),
        }),
        delete: operation({
          tag: 'Users',
          operationId: 'unregisterAccountSync',
          summary: 'Stop account sync and delete the sync key on this node',
          description:
            'Data already synced to this node is kept; no further changes are exchanged with the accounts other devices.',
          sideEffect: 'write',
          security: signedSecurity,
          responses: responses(
            {
              200: jsonResponse(
                'Account sync unregistered',
                {
                  allOf: [
                    successSchema,
                    {
                      type: 'object',
                      properties: { status: ref('AccountSyncStatus') },
                    },
                  ],
                },
                { success: true, status: { registered: false } }
              ),
            },
            [400, 401, 403, 500]
          ),
        }),
      },
      '/api/user/merge-guest': {
        post: operation({
          tag: 'Users',
          operationId: 'mergeGuest',
          summary: "Give a guest's groups and files to the signed-in account",
          description:
            'Signed by the account. The body carries the EIP-191 signature of the guest over "most-box-guest-merge-v1", the guest address and the account address (lowercase, newline separated). Groups and files the account already has keep the account\'s settings; the guest\'s own records on this node are removed. Safe to repeat.',
          sideEffect: 'write',
          security: signedSecurity,
          requestBody: jsonRequest({
            type: 'object',
            required: ['guest', 'signature'],
            properties: {
              guest: { type: 'string', pattern: '^0x[0-9a-fA-F]{40}$' },
              signature: { type: 'string', pattern: '^0x[0-9a-fA-F]{130}$' },
            },
          }),
          responses: responses(
            {
              200: jsonResponse('What the guest had on this node', {
                allOf: [
                  successSchema,
                  {
                    type: 'object',
                    properties: {
                      groups: { type: 'integer', minimum: 0 },
                      files: { type: 'integer', minimum: 0 },
                    },
                  },
                ],
              }),
            },
            [400, 401, 403, 500]
          ),
        }),
      },
      '/api/files': {
        get: operation({
          tag: 'Files',
          operationId: 'listPublishedFiles',
          summary: 'List published files for the authenticated user',
          security: signedSecurity,
          responses: responses(
            {
              200: jsonResponse('Published file list', {
                type: 'array',
                items: ref('PublishedFile'),
              }),
            },
            [401, 403, 500]
          ),
        }),
      },
      '/api/files/{cid}': {
        delete: operation({
          tag: 'Files',
          operationId: 'deleteFile',
          summary: 'Delete a published file and stop local seeding',
          sideEffect: 'write',
          security: signedSecurity,
          parameters: [cidParameter],
          responses: responses(
            {
              200: jsonResponse('Updated published file list', {
                type: 'array',
                items: ref('PublishedFile'),
              }),
            },
            [400, 401, 403, 404, 500]
          ),
        }),
      },
      '/api/files/{cid}/cache': {
        post: operation({
          tag: 'Downloads',
          operationId: 'cacheFileByCid',
          summary: 'Pull a collection file into the node cache',
          sideEffect: 'write',
          security: signedSecurity,
          parameters: [cidParameter],
          requestBody: jsonRequest(ref('CacheRequest')),
          responses: responses(
            {
              200: jsonResponse('Cache pull result', ref('DownloadResult')),
            },
            [400, 401, 403, 404, 413, 500]
          ),
        }),
      },
      '/api/publish': {
        post: operation({
          tag: 'Files',
          operationId: 'publishFile',
          summary: 'Publish a file and start seeding by CID',
          sideEffect: 'write',
          security: signedSecurity,
          parameters: [
            {
              name: 'renameOnConflict',
              in: 'query',
              required: false,
              description:
                'true: a name the library already uses for other content gets a number, name (1).ext, instead of 409.',
              schema: { type: 'string', enum: ['true'] },
            },
          ],
          requestBody: {
            required: true,
            content: {
              'multipart/form-data': {
                schema: {
                  type: 'object',
                  required: ['file'],
                  properties: { file: { type: 'string', format: 'binary' } },
                },
                example: { file: '<binary>' },
              },
            },
          },
          responses: responses(
            {
              200: jsonResponse(
                'Published CID and most:// link',
                ref('PublishResult')
              ),
            },
            [400, 401, 403, 413, 500]
          ),
        }),
      },
      '/api/folder/share': {
        post: operation({
          tag: 'Files',
          operationId: 'shareFolder',
          summary: 'Share a file-library folder as a UnixFS collection',
          sideEffect: 'write',
          security: signedSecurity,
          requestBody: jsonRequest({
            type: 'object',
            required: ['path'],
            properties: { path: { type: 'string' } },
          }),
          responses: responses(
            {
              200: jsonResponse(
                'Folder collection CID and most:// link',
                ref('PublishResult')
              ),
            },
            [400, 401, 403, 413, 500]
          ),
        }),
      },
      '/api/folder/shares': {
        get: operation({
          tag: 'Files',
          operationId: 'listFolderShares',
          summary: 'List folder shares for the authenticated user',
          security: signedSecurity,
          responses: responses(
            {
              200: jsonResponse('Folder share list', {
                type: 'array',
                items: ref('PublishedFile'),
              }),
            },
            [401, 403, 500]
          ),
        }),
      },
      '/api/collections/{cid}': {
        get: operation({
          tag: 'Files',
          operationId: 'getCollection',
          summary: 'Read a UnixFS collection by root CID',
          security: signedSecurity,
          parameters: [cidParameter],
          responses: responses(
            {
              200: jsonResponse(
                'Collection metadata and child CIDs',
                ref('Collection')
              ),
            },
            [400, 401, 403, 404, 500]
          ),
        }),
      },
      '/api/download/check': {
        post: operation({
          tag: 'Downloads',
          operationId: 'checkDownloadAvailability',
          summary: 'Check local or online CID availability',
          security: signedSecurity,
          requestBody: jsonRequest(ref('DownloadCheckRequest'), {
            link: 'most://<cid>?filename=example.txt',
            timeout: 5000,
          }),
          responses: responses(
            {
              200: jsonResponse('Download availability result', {
                allOf: [
                  successSchema,
                  { type: 'object', additionalProperties: true },
                ],
              }),
            },
            [400, 401, 403, 404, 500]
          ),
        }),
      },
      '/api/download': {
        post: operation({
          tag: 'Downloads',
          operationId: 'startDownload',
          summary: 'Start a CID-verified download',
          description:
            'Successful content is retained and seeded automatically.',
          sideEffect: 'write',
          security: signedSecurity,
          requestBody: jsonRequest(ref('DownloadRequest')),
          responses: responses(
            {
              200: jsonResponse(
                'Download task or local result',
                ref('DownloadResult')
              ),
            },
            [400, 401, 403, 404, 413, 500]
          ),
        }),
      },
      '/api/download/tasks': {
        get: operation({
          tag: 'Downloads',
          operationId: 'listDownloadTasks',
          summary: 'List active downloads for the authenticated user',
          security: signedSecurity,
          responses: responses(
            {
              200: jsonResponse('Active download tasks', {
                type: 'array',
                items: ref('DownloadTask'),
              }),
            },
            [401, 403]
          ),
        }),
      },
      '/api/download/cancel': {
        post: operation({
          tag: 'Downloads',
          operationId: 'cancelDownload',
          summary: 'Cancel an active download task',
          sideEffect: 'write',
          security: signedSecurity,
          requestBody: jsonRequest({
            type: 'object',
            required: ['taskId'],
            properties: { taskId: { type: 'string' } },
          }),
          responses: responses(
            {
              200: jsonResponse('Cancellation result', ref('SuccessResponse')),
            },
            [400, 401, 403, 404, 500]
          ),
        }),
      },
      '/api/files/{cid}/download': {
        get: operation({
          tag: 'Downloads',
          operationId: 'downloadFileByCid',
          summary: 'Read a locally held file by CID',
          security: [],
          parameters: [
            cidParameter,
            {
              name: 'Range',
              in: 'header',
              required: false,
              description: 'Optional byte range, for example bytes=0-1023.',
              schema: { type: 'string' },
            },
          ],
          responses: responses(
            {
              200: {
                description: 'Complete file bytes',
                content: {
                  'application/octet-stream': {
                    schema: { type: 'string', format: 'binary' },
                  },
                },
                headers: {
                  'Accept-Ranges': {
                    schema: { type: 'string', const: 'bytes' },
                  },
                },
              },
              206: {
                description: 'Requested byte range',
                content: {
                  'application/octet-stream': {
                    schema: { type: 'string', format: 'binary' },
                  },
                },
              },
              416: { description: 'Requested range is not satisfiable' },
            },
            [400, 404]
          ),
        }),
      },
      '/api/channels': {
        get: operation({
          tag: 'Channels',
          operationId: 'listChannels',
          summary: 'List authenticated user channels',
          security: signedSecurity,
          parameters: [
            queryParameter(
              'type',
              { type: 'string' },
              'Optional channel type filter.'
            ),
          ],
          responses: responses(
            {
              200: jsonResponse('Channel list', {
                type: 'array',
                items: ref('Channel'),
              }),
            },
            [401, 403, 500]
          ),
        }),
        post: operation({
          tag: 'Channels',
          operationId: 'createChannel',
          summary: 'Create or join a P2P channel',
          sideEffect: 'write',
          security: signedSecurity,
          requestBody: jsonRequest(ref('ChannelCreateRequest')),
          responses: responses(
            {
              200: jsonResponse('Channel metadata', {
                allOf: [successSchema, ref('Channel')],
              }),
            },
            [400, 401, 403, 409, 500]
          ),
        }),
        delete: operation({
          tag: 'Channels',
          operationId: 'leaveChannel',
          summary: 'Leave a P2P channel',
          sideEffect: 'dangerous',
          confirmation: true,
          security: signedSecurity,
          requestBody: jsonRequest(ref('ChannelLeaveRequest')),
          responses: responses(
            {
              200: jsonResponse('Updated channel list', {
                allOf: [
                  successSchema,
                  {
                    type: 'object',
                    properties: {
                      channels: { type: 'array', items: ref('Channel') },
                    },
                  },
                ],
              }),
            },
            [400, 401, 403, 404, 500]
          ),
        }),
      },
      '/api/channels/{name}/history': {
        get: operation({
          tag: 'Channels',
          operationId: 'listChannelHistory',
          summary: 'Read a stable page of channel history',
          description:
            'Messages are returned oldest first. Pass nextCursor as before to read older messages. Cursors are exclusive and bound to the channel; newly appended messages do not move the page boundary.',
          security: signedSecurity,
          parameters: [
            channelNameParameter,
            queryParameter(
              'limit',
              { type: 'integer', minimum: 1, maximum: 100, default: 50 },
              'Maximum messages to return.'
            ),
            queryParameter(
              'before',
              { type: 'string' },
              'Opaque nextCursor from the previous page. Omit for the newest page.'
            ),
          ],
          responses: responses(
            {
              200: jsonResponse(
                'Channel history page',
                ref('ChannelHistoryPage')
              ),
            },
            [400, 401, 403, 404, 500]
          ),
        }),
      },
      '/api/channels/{name}/messages': {
        get: operation({
          tag: 'Channels',
          operationId: 'listChannelMessages',
          summary: 'Read P2P channel messages',
          security: signedSecurity,
          parameters: [
            channelNameParameter,
            queryParameter(
              'limit',
              { type: 'integer', minimum: 1, maximum: 1000, default: 100 },
              'Maximum messages to return.'
            ),
            queryParameter(
              'offset',
              { type: 'integer', minimum: 0, default: 0 },
              'Message offset.'
            ),
          ],
          responses: responses(
            {
              200: jsonResponse('Channel messages', {
                type: 'array',
                items: ref('ChannelMessage'),
              }),
            },
            [400, 401, 403, 404, 500]
          ),
        }),
        post: operation({
          tag: 'Channels',
          operationId: 'sendChannelMessage',
          summary: 'Send a P2P channel message',
          description:
            'The client signs the body with its device key; the node checks the signature, the certificate and that body.author is the signed-in account. body.id (UUID v4) makes retries idempotent for one author in one channel, including after restart. The same id with a different body returns 409.',
          sideEffect: 'write',
          security: signedSecurity,
          parameters: [channelNameParameter],
          requestBody: jsonRequest(ref('ChannelMessageRequest')),
          responses: responses(
            {
              200: jsonResponse('Created channel message', {
                allOf: [
                  successSchema,
                  {
                    type: 'object',
                    properties: { message: ref('ChannelMessage') },
                  },
                ],
              }),
            },
            [400, 401, 403, 404, 409, 500]
          ),
        }),
      },
      '/api/channels/{name}/messages/{id}/delivery': {
        get: operation({
          tag: 'Channels',
          operationId: 'getMessageDelivery',
          summary: 'Count the other nodes that hold a message you sent',
          security: signedSecurity,
          parameters: [
            channelNameParameter,
            pathParameter('id', 'clientMessageId of the message.'),
          ],
          responses: responses(
            {
              200: jsonResponse('Message delivery', {
                type: 'object',
                required: ['nodes'],
                properties: {
                  nodes: {
                    type: ['integer', 'null'],
                    minimum: 0,
                    description:
                      'Nodes that confirmed holding the message; null when this node did not write it',
                  },
                },
              }),
            },
            [400, 401, 403, 404, 500]
          ),
        }),
      },
      '/api/channels/{name}/member-profiles': {
        get: operation({
          tag: 'Channels',
          operationId: 'listChannelMemberProfiles',
          summary: 'Read persisted channel member profiles',
          security: signedSecurity,
          parameters: [channelNameParameter],
          responses: responses(
            {
              200: jsonResponse('Channel member profiles', {
                type: 'array',
                items: ref('ChannelMemberProfile'),
              }),
            },
            [400, 401, 403, 404, 500]
          ),
        }),
      },
      '/api/channels/{name}/member-profile': {
        post: operation({
          tag: 'Channels',
          operationId: 'updateChannelMemberProfile',
          summary: 'Update the authenticated channel member profile',
          sideEffect: 'write',
          security: signedSecurity,
          parameters: [channelNameParameter],
          requestBody: jsonRequest(ref('ChannelMemberProfileRequest')),
          responses: responses(
            {
              200: jsonResponse('Updated member profile', {
                allOf: [
                  successSchema,
                  {
                    type: 'object',
                    properties: {
                      member: ref('ChannelMemberProfile'),
                      event: ref('ChannelMessage'),
                    },
                  },
                ],
              }),
            },
            [400, 401, 403, 404, 500]
          ),
        }),
      },
      '/api/channels/{name}/peers': {
        get: operation({
          tag: 'Channels',
          operationId: 'listChannelPeers',
          summary: 'List connected channel peers',
          security: signedSecurity,
          parameters: [channelNameParameter],
          responses: responses(
            {
              200: jsonResponse('Channel peers', {
                type: 'array',
                items: { type: 'object', additionalProperties: true },
              }),
            },
            [400, 401, 403, 404, 500]
          ),
        }),
      },
      '/api/channels/{name}/presence': {
        get: operation({
          tag: 'Channels',
          operationId: 'listChannelPresence',
          summary: 'List active channel presence',
          security: signedSecurity,
          parameters: [channelNameParameter],
          responses: responses(
            {
              200: jsonResponse('Channel presence', {
                type: 'array',
                items: ref('ChannelPresence'),
              }),
            },
            [400, 401, 403, 404, 500]
          ),
        }),
      },
      '/api/channels/{name}/remark': {
        put: operation({
          tag: 'Channels',
          operationId: 'updateChannelRemark',
          summary: 'Set an authenticated user channel remark',
          sideEffect: 'write',
          security: signedSecurity,
          parameters: [channelNameParameter],
          requestBody: jsonRequest(ref('ChannelRemarkRequest')),
          responses: responses(
            {
              200: jsonResponse('Updated channel remark', {
                allOf: [
                  successSchema,
                  {
                    type: 'object',
                    properties: { remark: { type: 'string' } },
                  },
                ],
              }),
            },
            [400, 401, 403, 404, 500]
          ),
        }),
      },
      '/api/channels/{name}/pin': {
        put: operation({
          tag: 'Channels',
          operationId: 'updateChannelPin',
          summary: 'Pin or unpin a channel',
          sideEffect: 'write',
          security: signedSecurity,
          parameters: [channelNameParameter],
          requestBody: jsonRequest(ref('ChannelPinRequest')),
          responses: responses(
            {
              200: jsonResponse('Updated pin state', {
                allOf: [
                  successSchema,
                  {
                    type: 'object',
                    properties: { pinned: { type: 'boolean' } },
                  },
                ],
              }),
            },
            [400, 401, 403, 404, 500]
          ),
        }),
      },
      '/api/channels/{name}/fold': {
        put: operation({
          tag: 'Channels',
          operationId: 'updateChannelFold',
          summary: 'Fold or unfold a channel',
          sideEffect: 'write',
          security: signedSecurity,
          parameters: [channelNameParameter],
          requestBody: jsonRequest(ref('ChannelFoldRequest')),
          responses: responses(
            {
              200: jsonResponse('Updated fold state', {
                allOf: [
                  successSchema,
                  {
                    type: 'object',
                    properties: { folded: { type: 'boolean' } },
                  },
                ],
              }),
            },
            [400, 401, 403, 404, 500]
          ),
        }),
      },
    },
  }
}

export function listOpenApiOperations(spec) {
  const operations = []
  for (const [path, pathItem] of Object.entries(spec?.paths || {})) {
    for (const [method, value] of Object.entries(pathItem || {})) {
      if (!['get', 'post', 'put', 'patch', 'delete'].includes(method)) continue
      operations.push({ path, method: method.toUpperCase(), operation: value })
    }
  }
  return operations
}

function pathTemplateMatches(template, pathname) {
  const templateParts = template.split('/').filter(Boolean)
  const pathParts = pathname.split('/').filter(Boolean)
  return (
    templateParts.length === pathParts.length &&
    templateParts.every((part, index) =>
      /^\{[^}]+\}$/.test(part)
        ? Boolean(pathParts[index])
        : part === pathParts[index]
    )
  )
}

export function findOpenApiOperation(spec, method, pathname) {
  const normalizedMethod = String(method || 'GET').toUpperCase()
  const normalizedPath = String(pathname || '/').split('?')[0]
  return listOpenApiOperations(spec).find(
    item =>
      item.method === normalizedMethod &&
      pathTemplateMatches(item.path, normalizedPath)
  )
}
