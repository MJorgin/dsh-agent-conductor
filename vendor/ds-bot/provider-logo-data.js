// Official provider and model-family marks shared by desktop, Web, and mobile views.
// Reuses verified marks from agent-logos.js and official vendor assets (see NOTICE).
// Kept free of React so both DOM and React Native renderers share one source of truth.
import { AGENT_LOGOS } from './agent-logos.js'

// Model-family matchers: matched first in model-centric views (Usage) so models
// served through aggregators or local agents display the underlying model's own mark.
const MODEL_MATCHERS = [
  ['deepseek', /(?<![a-z0-9])deepseek|deep[\s_-]?seek/i],
  ['anthropic', /(?<![a-z0-9])(?:anthropic|claude|(?:sonnet|opus|haiku)[-_.\s]?\d)/i],
  ['openai', /(?<![a-z0-9])(?:openai|chatgpt|codex)(?![a-z0-9])|(^|[/:\s_-])(gpt|o1|o3|o4)([-\d.\s/:]|$)/i],
  ['google', /(?<![a-z0-9])(?:google|gemini|vertex|gemma)/i],
  ['xai', /(?<![a-z0-9])(?:xai|x[.-]ai|grok(?:\d|(?![a-z]))|spacexai)/i],
  ['qwen', /(^|[/:\s_-])(?:qwen|qwq|qvq)|(?<![a-z0-9])(?:dashscope|alibaba|aliyun|bailian|tongyi)(?![a-z0-9])|阿里云|百炼|通义/i],
  ['kimi', /(?<![a-z0-9])(?:moonshot(?:ai)?|kimi(?:\d|(?![a-z])))|月之暗面/i],
  ['zhipu', /(?<![a-z0-9])(?:zhipu|bigmodel|chatglm|z\.ai|zai(?![a-z0-9]))|(^|[/:\s_-])glm([-\d.\s/:]|$)|智谱/i],
  ['minimax', /(?<![a-z0-9])minimax|(^|[/:\s_-])abab\d/i],
  ['mistral', /(?<![a-z0-9])(?:mistral|codestral|mixtral|pixtral|devstral|magistral|ministral)/i],
  ['meta', /(?<![a-z0-9])(?:meta(?![a-z0-9])|llama(?:\d|(?![a-z])))/i],
  ['doubao', /(?<![a-z0-9])doubao|豆包/i],
  ['seed', /(?<![a-z0-9])bytedance|(?<![a-z])seed[-_\s]?\d/i],
  ['xiaomi', /(?<![a-z0-9])(?:xiaomi|mimo(?:\d|(?![a-z])))|小米/i],
  ['stepfun', /(?<![a-z0-9])stepfun|阶跃|(^|[/:\s_-])step-[\d.]/i],
  ['hunyuan', /(?<![a-z0-9])hunyuan|混元/i],
  ['yi', /(?<![a-z0-9])(?:01[\s_-]?ai|lingyi)|零一万物|(^|[/:_\s-])yi-(?:\d|(?:large|medium|spark|lightning|vision|coder|vl)\b)/i],
  ['cohere', /(?<![a-z0-9])cohere(?![a-z0-9])|(?<![a-z0-9])command[-\s]?[ra](?:\d|(?![a-z]))/i],
  ['devin', /(?<![a-z0-9])(?:devin|cognition)(?![a-z0-9])|(^|[/:\s_-])swe-[\d.]/i],
  ['cursor', /(?<![a-z0-9])cursor(?![a-z0-9])|(^|[/:\s_-])composer-[\d.]/i],
]

// Platform, aggregator, and local-agent matchers: matched first in provider lists
// (Settings -> Providers) so gateways like Azure OpenAI or OpenRouter show their own mark.
const PLATFORM_MATCHERS = [
  ['azure', /\bazure\b/i],
  ['github', /\bgithub\b|\bcopilot\b/i],
  ['volcengine', /\bvolcengine\b|\bvolcano\b|\bark\b|火山|方舟/i],
  ['tencent', /\btencent\b|腾讯云/i],
  ['siliconflow', /\bsiliconflow\b|\bsiliconcloud\b|硅基流动/i],
  ['openrouter', /\bopenrouter\b/i],
  ['ollama', /\bollama\b/i],
  ['lmstudio', /\blm[\s_-]?studio\b/i],
  ['groq', /\bgroq\b/i],
  ['cerebras', /\bcerebras\b/i],
  ['together', /\btogether\b/i],
  ['huggingface', /\bhugging[\s_-]?face\b/i],
  ['cloudflare', /\bcloudflare\b/i],
  ['vercel', /\bvercel\b/i],
  ['antigravity', /\bantigravity\b/i],
  ['opencode', /\bopencode\b/i],
  ['cline', /\bcline\b/i],
  ['windsurf', /\bwindsurf\b/i],
]

function matchText(text, lists) {
  if (text === '') return null
  for (const list of lists) {
    for (const [id, pattern] of list) {
      if (pattern.test(text)) return id
    }
  }
  return null
}

/**
 * Resolves a canonical logo id from provider/model metadata.
 * - prefer: 'provider' (default) checks provider fields first (Settings -> Providers).
 * - prefer: 'model' checks model family first, then falls back to provider (Usage).
 * @param {{ provider?: string, providerName?: string, model?: string, name?: string, prefer?: 'provider' | 'model' }} [info]
 * @returns {string | null}
 */
export function matchProviderId({ provider, providerName, model, name, prefer = 'provider' } = {}) {
  const providerText = [provider, providerName].filter(Boolean).join(' ')
  const modelText = [model, name].filter(Boolean).join(' ')
  if (prefer === 'model') {
    return matchText(modelText, [MODEL_MATCHERS, PLATFORM_MATCHERS])
      ?? matchText(providerText, [PLATFORM_MATCHERS, MODEL_MATCHERS])
  }
  return matchText(providerText, [PLATFORM_MATCHERS, MODEL_MATCHERS])
    ?? matchText(modelText, [MODEL_MATCHERS, PLATFORM_MATCHERS])
}

const RAW_MARKS = {
  "deepseek": {
    "kind": "svg",
    "viewBox": "-0.5 -3.56 24.16 24.16",
    "nodes": [
      [
        "path",
        {
          "d": "M22.9168 1.43018C22.6713 1.31018 22.5658 1.53918 22.4223 1.65519C22.3733 1.69269 22.3318 1.74169 22.2903 1.78669C21.9317 2.1697 21.5127 2.42121 20.9657 2.39121C20.1657 2.34621 19.4827 2.59771 18.8787 3.20973C18.7502 2.45521 18.3236 2.0047 17.6746 1.71569C17.3351 1.56568 16.9916 1.41518 16.7536 1.08867C16.5876 0.856163 16.5421 0.597155 16.4591 0.341647C16.4061 0.187643 16.3536 0.0301382 16.1761 0.00363739C15.9836 -0.0263635 15.9081 0.135141 15.8326 0.270145C15.5306 0.822162 15.4136 1.43018 15.4251 2.0462C15.4516 3.43174 16.0366 4.53527 17.1991 5.3203C17.3311 5.4103 17.3651 5.5003 17.3236 5.63181C17.2441 5.90231 17.1501 6.16482 17.0671 6.43533C17.0141 6.60784 16.9351 6.64584 16.7501 6.57033C16.1121 6.30383 15.5611 5.90931 15.074 5.4328C14.2475 4.63328 13.5 3.75075 12.568 3.05973C12.349 2.89822 12.13 2.74822 11.9034 2.60522C10.9524 1.68169 12.028 0.923165 12.277 0.833162C12.5375 0.739159 12.3675 0.41615 11.5259 0.42015C10.6844 0.42365 9.91439 0.705658 8.93286 1.08117C8.78935 1.13767 8.63835 1.17867 8.48384 1.21267C7.59332 1.04367 6.66829 1.00617 5.70226 1.11517C3.88321 1.31768 2.43016 2.1777 1.36213 3.64575C0.0790928 5.4103 -0.222916 7.41536 0.146595 9.50642C0.535106 11.7105 1.66014 13.535 3.38869 14.9616C5.18125 16.4406 7.24581 17.1657 9.60138 17.0266C11.0319 16.9441 12.6245 16.7526 14.421 15.2321C14.874 15.4576 15.3496 15.5476 16.1381 15.6151C16.7456 15.6716 17.3306 15.5851 17.7836 15.4911C18.4931 15.3411 18.4441 14.6841 18.1876 14.5636C16.1081 13.595 16.5646 13.9891 16.1496 13.67C17.2061 12.42 18.8202 10.1979 19.3182 7.17235C19.3672 6.83834 19.4297 6.36783 19.4222 6.09732C19.4182 5.93231 19.4562 5.86831 19.6447 5.84931C20.1657 5.78931 20.6712 5.64681 21.1357 5.3913C22.4833 4.65528 23.0268 3.44624 23.1548 1.9972C23.1738 1.77569 23.1508 1.54668 22.9168 1.43018ZM11.1749 14.4736C9.15936 12.889 8.18184 12.3675 7.77832 12.39C7.40081 12.4125 7.46881 12.8445 7.55182 13.126C7.63882 13.404 7.75182 13.5955 7.91033 13.8396C8.01983 14.0011 8.09533 14.2411 7.80083 14.4216C7.15181 14.8231 6.02327 14.2866 5.97027 14.2601C4.65673 13.4865 3.5587 12.4655 2.78467 11.069C2.03715 9.72493 1.60314 8.28289 1.53164 6.74384C1.51264 6.37233 1.62214 6.24082 1.99215 6.17332C2.47916 6.08332 2.98118 6.06432 3.46769 6.13582C5.52476 6.43633 7.27581 7.35586 8.74385 8.8129C9.58188 9.64243 10.2159 10.634 10.8689 11.6025C11.5634 12.631 12.3105 13.611 13.262 14.4146C13.598 14.6961 13.866 14.9101 14.1225 15.0681C13.349 15.1546 12.058 15.1731 11.1749 14.4746L11.1749 14.4736ZM12.141 8.25988C12.141 8.09488 12.273 7.96338 12.439 7.96338C12.4765 7.96338 12.5105 7.97088 12.541 7.98188C12.5825 7.99688 12.6205 8.01938 12.6505 8.05338C12.7035 8.10588 12.7335 8.18088 12.7335 8.25988C12.7335 8.42489 12.6015 8.55639 12.4355 8.55639C12.2695 8.55639 12.141 8.42489 12.141 8.25988ZM15.1415 9.79893C14.949 9.87793 14.7565 9.94544 14.5715 9.95294C14.2845 9.96794 13.9715 9.85143 13.8015 9.70893C13.5375 9.48742 13.3485 9.36342 13.2695 8.97691C13.2355 8.8119 13.2545 8.55639 13.2845 8.40989C13.3525 8.09438 13.277 7.89187 13.0545 7.70787C12.8735 7.55786 12.643 7.51636 12.39 7.51636C12.2955 7.51636 12.209 7.47486 12.1445 7.44136C12.039 7.38886 11.9519 7.25735 12.035 7.09585C12.0615 7.04335 12.19 6.91584 12.22 6.89334C12.5635 6.69784 12.9595 6.76184 13.326 6.90834C13.6655 7.04735 13.9225 7.30236 14.292 7.66287C14.6695 8.09838 14.7375 8.21838 14.9525 8.54539C15.1225 8.8009 15.277 9.06341 15.3831 9.36392C15.4471 9.55142 15.3641 9.70493 15.1415 9.79893Z",
          "fill": "#4D6BFE"
        }
      ]
    ]
  },
  "openai": {
    "kind": "svg",
    "viewBox": "146.6436 146.6436 422.3548 422.3548",
    "nodes": [
      [
        "path",
        {
          "d": "M508.749 317.399C516.777 287.314 508.991 253.884 485.389 230.282C461.788 206.681 428.36 198.895 398.273 206.923C376.231 184.928 343.39 174.956 311.148 183.596C278.906 192.234 255.45 217.292 247.36 247.361C217.291 255.451 192.233 278.91 183.595 311.149C174.957 343.391 184.927 376.232 206.924 398.274C198.896 428.359 206.683 461.789 230.284 485.391C253.885 508.992 287.313 516.779 317.401 508.75C339.442 530.745 372.286 540.717 404.525 532.079C436.767 523.441 460.223 498.384 468.313 468.315C498.383 460.224 523.44 436.766 532.078 404.526C540.716 372.285 530.747 339.443 508.749 317.402V317.399ZM470.899 244.776C486.892 260.77 493.488 282.601 490.687 303.412L415.577 260.046C412.411 258.218 408.509 258.218 405.345 260.046L317.401 310.82V277.526C317.401 275.191 318.652 273.005 320.676 271.837L387.644 233.174C414.178 218.353 448.346 222.223 470.901 244.776H470.899ZM357.837 311.144L398.275 334.491V381.185L357.837 404.532L317.398 381.185V334.491L357.837 311.144ZM264.776 269.693C265.207 239.305 285.644 211.649 316.453 203.393C338.3 197.54 360.505 202.744 377.127 215.573L302.014 258.937C298.848 260.764 296.898 264.144 296.898 267.798V369.346L268.065 352.699C266.043 351.531 264.776 349.353 264.776 347.017V269.691V269.693ZM203.391 316.454C209.244 294.608 224.854 277.978 244.276 269.999V356.73C244.276 360.384 246.226 363.763 249.392 365.591L337.337 416.365L308.503 433.013C306.481 434.181 303.961 434.188 301.939 433.02L234.971 394.357C208.868 378.789 195.138 347.261 203.391 316.454ZM244.775 470.9C228.781 454.906 222.186 433.075 224.986 412.264L300.096 455.63C303.263 457.457 307.164 457.457 310.328 455.63L398.273 404.856V438.149C398.273 440.485 397.022 442.671 394.997 443.839L328.029 482.502C301.495 497.322 267.327 493.452 244.772 470.9H244.775ZM450.897 445.982C450.466 476.371 430.029 504.027 399.22 512.283C377.373 518.136 355.168 512.932 338.547 500.102L413.659 456.738C416.826 454.911 418.775 451.532 418.775 447.877V346.329L447.609 362.977C449.631 364.145 450.897 366.323 450.897 368.659V445.985V445.982ZM512.282 399.221C506.429 421.068 490.819 437.697 471.397 445.676V358.946C471.397 355.292 469.448 351.912 466.281 350.085L378.336 299.311L407.17 282.663C409.192 281.495 411.712 281.487 413.734 282.655L480.702 321.318C506.805 336.887 520.536 368.415 512.282 399.221Z",
          "fill": "currentColor"
        }
      ]
    ]
  },
  "anthropic": {
    "kind": "agent-path",
    "agent": "claude-code",
    "fill": "#D97757"
  },
  "google": {
    "kind": "image",
    "src": "data:image/png;base64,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"
  },
  "xai": {
    "kind": "svg",
    "viewBox": "-97.5238 -115.6998 1219.0476 1219.0476",
    "nodes": [
      [
        "path",
        {
          "d": "M395.479 633.828L735.91 381.105C752.599 368.715 776.454 373.548 784.406 392.792C826.26 494.285 807.561 616.253 724.288 699.996C641.016 783.739 525.151 802.104 419.247 760.277L303.556 814.143C469.49 928.202 670.987 899.995 796.901 773.282C896.776 672.843 927.708 535.937 898.785 412.476L899.047 412.739C857.105 231.37 909.358 158.874 1016.4 10.6326C1018.93 7.11771 1021.47 3.60279 1024 0L883.144 141.651V141.212L395.392 633.916",
          "fill": "currentColor"
        }
      ],
      [
        "path",
        {
          "d": "M325.226 695.251C206.128 580.84 226.662 403.776 328.285 301.668C403.431 226.097 526.549 195.254 634.026 240.596L749.454 186.994C728.657 171.88 702.007 155.623 671.424 144.2C533.19 86.9942 367.693 115.465 255.323 228.382C147.234 337.081 113.244 504.215 171.613 646.833C215.216 753.423 143.739 828.818 71.7385 904.916C46.2237 931.893 20.6216 958.87 0 987.429L325.139 695.339",
          "fill": "currentColor"
        }
      ]
    ]
  },
  "qwen": {
    "kind": "svg",
    "viewBox": "-1.5 -1.5 23 23",
    "nodes": [
      [
        "path",
        {
          "d": "M16.4317 2.35157H11.5088C11.5088 2.14167 11.453 1.93176 11.3448 1.74482L10.6855 0.60346C10.4691 0.229567 10.0689 -0.0032959 9.63601 -0.0032959H8.31755C7.88462 -0.0032959 7.48449 0.226288 7.26803 0.60346L5.25097 4.09641C5.03451 4.4703 5.03451 4.93275 5.25097 5.30664L5.9102 6.448C6.12667 6.82189 6.5268 7.05476 6.95973 7.05476H16.4284C16.8613 7.05476 17.2615 6.82517 17.4779 6.448L18.1372 5.30664C18.3536 4.93275 18.3536 4.4703 18.1372 4.09641L17.4779 2.95505C17.2615 2.58116 16.8613 2.34829 16.4284 2.34829L16.4317 2.35157Z",
          "fill": "#082DFF"
        }
      ],
      [
        "path",
        {
          "d": "M0.164057 8.25187L2.62388 12.5156C2.44349 12.6205 2.28934 12.7714 2.18111 12.9583L1.52188 14.0997C1.30542 14.4736 1.30542 14.936 1.52188 15.3099L2.18111 16.4513C2.39758 16.8252 2.79771 17.058 3.23064 17.058H7.26475C7.69767 17.058 8.09781 16.8284 8.31427 16.4513L8.9735 15.3099C9.18997 14.936 9.18997 14.4736 8.9735 14.0997L4.2408 5.90027C4.02434 5.52638 3.62421 5.29352 3.19128 5.29352H1.87281C1.43989 5.29352 1.03975 5.5231 0.82329 5.90027L0.164057 7.04163C-0.0524071 7.41553 -0.0524071 7.87797 0.164057 8.25187Z",
          "fill": "#082DFF"
        }
      ],
      [
        "path",
        {
          "d": "M13.4077 19.3932L15.8675 15.1295C16.0479 15.2345 16.2578 15.2935 16.4743 15.2935H17.7927C18.2257 15.2935 18.6258 15.0639 18.8423 14.6868L19.5015 13.5454C19.718 13.1715 19.718 12.7091 19.5015 12.3352L17.4844 8.84223C17.268 8.46834 16.8678 8.23547 16.4349 8.23547H15.1164C14.6835 8.23547 14.2834 8.46506 14.0669 8.84223L9.33422 17.0416C9.11776 17.4155 9.11776 17.878 9.33422 18.2519L9.99346 19.3932C10.2099 19.7671 10.6101 20 11.043 20H12.3614C12.7944 20 13.1945 19.7704 13.411 19.3932H13.4077Z",
          "fill": "#082DFF"
        }
      ]
    ]
  },
  "kimi": {
    "kind": "svg",
    "viewBox": "28 28 126 126",
    "nodes": [
      [
        "path",
        {
          "d": "M139.13 36.5137C144.237 36.5137 148.377 40.6535 148.377 45.7602C148.377 50.867 144.237 55.0068 139.13 55.0068L130.972 55.0068C130.371 55.0068 129.884 54.5198 129.884 53.919L129.884 45.7602C129.884 40.6535 134.024 36.5137 139.13 36.5137Z",
          "fill": "#1783FF"
        }
      ],
      [
        "path",
        {
          "d": "M87.2905 90.3594L122.186 55.739C122.842 55.0865 122.473 53.7744 121.625 53.7744H102.848C102.644 53.7744 102.447 53.8577 102.288 54.0174L64.6898 91.3104C64.1035 91.8866 63.2366 91.3729 63.2366 90.4496V54.8782C63.2366 54.2673 62.8351 53.7744 62.3443 53.7744H49.406C48.9152 53.7744 48.5137 54.2673 48.5137 54.8782V131.575C48.5137 132.186 48.9152 132.679 49.406 132.679H62.3443C62.8351 132.679 63.2366 132.186 63.2366 131.575V115.948C63.2366 115.615 63.3577 115.295 63.5681 115.087L75.2254 103.522C75.5058 103.244 75.8946 103.202 76.2069 103.411L107.386 126.354C112.492 129.791 118.196 131.901 123.99 132.526C124.506 132.581 124.952 132.068 124.952 131.422V116.705C124.952 116.142 124.614 115.684 124.162 115.615C120.752 115.08 117.425 113.761 114.417 111.734L87.4244 92.1921C86.8635 91.8172 86.7934 90.8523 87.2905 90.3594Z",
          "fill": "currentColor"
        }
      ]
    ]
  },
  "zhipu": {
    "kind": "svg",
    "viewBox": "3.5 3.5 23 23",
    "nodes": [
      [
        "path",
        {
          "d": "M15.47,7.1l-1.3,1.85c-0.2,0.29-0.54,0.47-0.9,0.47h-7.1V7.09C6.16,7.1,15.47,7.1,15.47,7.1z",
          "fill": "currentColor"
        }
      ],
      [
        "polygon",
        {
          "points": "24.3,7.1 13.14,22.91 5.7,22.91 16.86,7.1",
          "fill": "currentColor"
        }
      ],
      [
        "path",
        {
          "d": "M14.53,22.91l1.31-1.86c0.2-0.29,0.54-0.47,0.9-0.47h7.09v2.33H14.53z",
          "fill": "currentColor"
        }
      ]
    ]
  },
  "minimax": {
    "kind": "svg",
    "viewBox": "13.3286 -0.1339 165.2679 165.2679",
    "nodes": [
      [
        "defs",
        null,
        [
          "linearGradient",
          {
            "id": "g",
            "gradientUnits": "userSpaceOnUse",
            "x1": "26",
            "y1": "0",
            "x2": "166",
            "y2": "0"
          },
          [
            "stop",
            {
              "stopColor": "#E21680"
            }
          ],
          [
            "stop",
            {
              "offset": "1",
              "stopColor": "#FF633A"
            }
          ]
        ]
      ],
      [
        "path",
        {
          "transform": "matrix(1,0,0,-1,0,165)",
          "d": "M109.13 129.161V35.839C109.13 33.101 106.902 30.879 104.17 30.879 101.436 30.879 99.21 33.106 99.21 35.839V47.393C99.21 49.21 97.737 50.682 95.92 50.682 94.103 50.682 92.631 49.21 92.631 47.393V35.839C92.631 29.477 97.808 24.3 104.17 24.3 110.532 24.3 115.709 29.477 115.709 35.839V129.161C115.709 131.9 117.935 134.121 120.668 134.121 123.401 134.121 125.627 131.894 125.627 129.161V55.642C125.627 49.28 130.804 44.103 137.166 44.103 143.528 44.103 148.705 49.28 148.705 55.642V99.697C148.705 102.434 150.933 104.657 153.664 104.657 156.398 104.657 158.624 102.43 158.624 99.697V61.093C158.624 59.276 160.097 57.803 161.915 57.803 163.732 57.803 165.203 59.276 165.203 61.093V99.697C165.203 106.059 160.026 111.236 153.664 111.236 147.303 111.236 142.126 106.059 142.126 99.697V55.642C142.126 52.904 139.9 50.682 137.166 50.682 134.433 50.682 132.206 52.909 132.206 55.642V129.161C132.206 135.523 127.03 140.7 120.668 140.7 114.306 140.7 109.13 135.523 109.13 129.161M76.118 129.161V79.211 46.963C76.118 44.23 73.89 42.003 71.158 42.003 68.424 42.003 66.198 44.225 66.198 46.963V99.702C66.198 106.063 61.021 111.241 54.659 111.241 48.298 111.241 43.12 106.063 43.12 99.702V77.348C43.12 74.615 40.893 72.389 38.161 72.389 35.428 72.389 33.201 74.61 33.201 77.348V85.451C33.201 87.268 31.729 88.74 29.911 88.74 28.094 88.74 26.622 87.268 26.622 85.451V77.348C26.622 70.981 31.81 65.804 38.171 65.804 44.532 65.804 49.71 70.981 49.71 77.343V99.697C49.71 102.43 51.936 104.657 54.67 104.657 57.402 104.657 59.629 102.434 59.629 99.697V46.958C59.629 40.596 64.806 35.419 71.168 35.419 77.529 35.419 82.706 40.596 82.706 46.958V129.161C82.706 131.894 84.933 134.121 87.666 134.121 90.399 134.121 92.625 131.9 92.625 129.161H92.615V61.093C92.615 59.276 94.089 57.803 95.905 57.803 97.722 57.803 99.194 59.276 99.194 61.093V129.161C99.194 135.523 94.018 140.7 87.656 140.7 81.294 140.7 76.118 135.523 76.118 129.161",
          "fill": "url(#g)"
        }
      ]
    ]
  },
  "mistral": {
    "kind": "svg",
    "viewBox": "-2.4107 -2.4107 166.8214 166.8214",
    "nodes": [
      [
        "rect",
        {
          "x": "31",
          "y": "31",
          "width": "20",
          "height": "20",
          "fill": "#FFAF01"
        }
      ],
      [
        "rect",
        {
          "x": "111",
          "y": "31",
          "width": "20",
          "height": "20",
          "fill": "#FFAF01"
        }
      ],
      [
        "rect",
        {
          "x": "71",
          "y": "91",
          "width": "20",
          "height": "20",
          "fill": "#E61300"
        }
      ],
      [
        "rect",
        {
          "x": "31",
          "y": "91",
          "width": "20",
          "height": "20",
          "fill": "#E61300"
        }
      ],
      [
        "rect",
        {
          "x": "111",
          "y": "91",
          "width": "20",
          "height": "20",
          "fill": "#E61300"
        }
      ],
      [
        "rect",
        {
          "x": "31",
          "y": "51",
          "width": "40",
          "height": "20",
          "fill": "#FF8204"
        }
      ],
      [
        "rect",
        {
          "x": "11",
          "y": "111",
          "width": "60",
          "height": "20",
          "fill": "#C4001D"
        }
      ],
      [
        "rect",
        {
          "x": "91",
          "y": "111",
          "width": "60",
          "height": "20",
          "fill": "#C4001D"
        }
      ],
      [
        "rect",
        {
          "x": "31",
          "y": "71",
          "width": "100",
          "height": "20",
          "fill": "#FA500F"
        }
      ],
      [
        "rect",
        {
          "x": "91",
          "y": "51",
          "width": "40",
          "height": "20",
          "fill": "#FF8204"
        }
      ]
    ]
  },
  "meta": {
    "kind": "svg",
    "viewBox": "960 708 1585 1585",
    "nodes": [
      [
        "path",
        {
          "d": "M2080,1000c-123.3911,0-219.8478,92.936-307.164,210.9931C1652.8473,1058.2153,1552.5,1000,1432.4138,1000,1187.5862,1000,1000,1318.6207,1000,1655.8621,1000,1866.8965,1102.0956,2000,1273.1035,2000c123.0805,0,211.6-58.0259,368.9655-333.1034,0,0,65.5973-115.8413,110.7249-195.6386q23.72,38.2978,49.9647,82.5351l73.7931,124.1379C2020.2989,1918.4789,2100.39,2000,2245.5172,2000c166.5959,0,259.31-134.9233,259.31-350.3448C2504.8276,1296.5517,2313.0118,1000,2080,1000ZM1522.069,1592.4138c-127.5862,200-171.7242,244.8276-242.7587,244.8276-73.1034,0-116.5517-64.1784-116.5517-178.6207,0-244.8276,122.069-495.1724,267.5862-495.1724,78.8013,0,144.6539,45.51,245.5224,189.9131C1580.088,1500.2723,1522.069,1592.4138,1522.069,1592.4138Zm481.5283-25.178-88.23-147.1481q-35.8152-58.2482-68.8384-107.23c79.52-122.7353,145.1135-183.8919,223.1261-183.8919,162.0691,0,291.7243,238.6207,291.7243,531.7241,0,111.7242-36.5935,176.5518-112.4139,176.5518C2176.2949,1837.2414,2141.5787,1789.2474,2003.5973,1567.2358Z",
          "fill": "#0081FB"
        }
      ]
    ]
  },
  "openrouter": {
    "kind": "svg",
    "viewBox": "-40 -187 1104 1104",
    "nodes": [
      [
        "path",
        {
          "d": "M795.893 0C915.776 0 1012.95 97.9963 1012.95 218.88C1012.95 339.764 915.776 437.76 795.893 437.76L1011.2 654.869C1038.55 682.447 1019.18 729.6 980.504 729.6H361.77C161.97 729.6 0 566.273 0 364.8C0 163.327 161.97 0 361.77 0L795.893 0ZM361.77 145.92C241.89 145.92 144.708 243.916 144.708 364.8C144.708 485.684 241.89 583.68 361.77 583.68C481.649 583.68 578.831 485.684 578.831 364.8C578.831 243.916 481.649 145.92 361.77 145.92Z",
          "fill": "currentColor"
        }
      ]
    ]
  },
  "ollama": {
    "kind": "image",
    "src": "data:image/png;base64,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",
    "invertDark": true
  },
  "groq": {
    "kind": "svg",
    "viewBox": "0.54 0.39 32 32",
    "nodes": [
      [
        "rect",
        {
          "x": "0.54",
          "y": "0.39",
          "width": "32",
          "height": "32",
          "rx": "7",
          "fill": "#F43E01"
        }
      ],
      [
        "path",
        {
          "d": "m18.445 4.406-9.468 13.74 7.341.665-1.69 9.578 9.469-13.74-7.342-.664 1.69-9.579Z",
          "fill": "#FFFFFF"
        }
      ]
    ]
  },
  "volcengine": {
    "kind": "svg",
    "viewBox": "-2 -6.64 88.27 88.27",
    "nodes": [
      [
        "path",
        {
          "d": "M34.82,28.93l-14.97,46.07h32.16l-14.97-46.07c-.35-1.08-1.88-1.08-2.23,0Z",
          "fill": "#00dcff"
        }
      ],
      [
        "path",
        {
          "d": "M12.83,42.36c-.35-1.08-1.88-1.08-2.23,0L0,75h9.42l7.01-21.57-3.59-11.06Z",
          "fill": "#00dcff"
        }
      ],
      [
        "path",
        {
          "d": "M29.52,20c-.35-1.08-1.88-1.08-2.23,0l-17.87,55h10.43l13.77-42.37-4.1-12.63Z",
          "fill": "#006aff"
        }
      ],
      [
        "path",
        {
          "d": "M71.73,36.43c-.35-1.08-1.88-1.08-2.23,0l-3.55,10.94,8.98,27.63h9.34l-12.53-38.57Z",
          "fill": "#00dcff"
        }
      ],
      [
        "path",
        {
          "d": "M50.82.81c-.35-1.08-1.88-1.08-2.23,0l-10.34,31.82,13.77,42.37h22.9L50.82.81Z",
          "fill": "#006aff"
        }
      ]
    ]
  },
  "doubao": {
    "kind": "svg",
    "viewBox": "-2.1417 -2.2857 28.5714 28.5714",
    "nodes": [
      [
        "path",
        {
          "d": "M5.31 15.756c.172-3.75 1.883-5.999 2.549-6.739-3.26 2.058-5.425 5.658-6.358 8.308v1.12C1.501 21.513 4.226 24 7.59 24a6.59 6.59 0 002.2-.375c.353-.12.7-.248 1.039-.378.913-.899 1.65-1.91 2.243-2.992-4.877 2.431-7.974.072-7.763-4.5l.002.001z",
          "fill": "#1E37FC"
        }
      ],
      [
        "path",
        {
          "d": "M22.57 10.283c-1.212-.901-4.109-2.404-7.397-2.8.295 3.792.093 8.766-2.1 12.773a12.782 12.782 0 01-2.244 2.992c3.764-1.448 6.746-3.457 8.596-5.219 2.82-2.683 3.353-5.178 3.361-6.66a2.737 2.737 0 00-.216-1.084v-.002z",
          "fill": "#37E1BE"
        }
      ],
      [
        "path",
        {
          "d": "M14.303 1.867C12.955.7 11.248 0 9.39 0 7.532 0 5.883.677 4.545 1.807 2.791 3.29 1.627 5.557 1.5 8.125v9.201c.932-2.65 3.097-6.25 6.357-8.307.5-.318 1.025-.595 1.569-.829 1.883-.801 3.878-.932 5.746-.706-.222-2.83-.718-5.002-.87-5.617h.001z",
          "fill": "#A569FF"
        }
      ],
      [
        "path",
        {
          "d": "M17.305 4.961a199.47 199.47 0 01-1.08-1.094c-.202-.213-.398-.419-.586-.622l-1.333-1.378c.151.615.648 2.786.869 5.617 3.288.395 6.185 1.898 7.396 2.8-1.306-1.275-3.475-3.487-5.266-5.323z",
          "fill": "#1E37FC"
        }
      ]
    ]
  },
  "seed": {
    "kind": "svg",
    "viewBox": "-49.925 -83.5562 624.0625 624.0625",
    "nodes": [
      [
        "path",
        {
          "d": "M0 24L1.5 433L90 410L90 47Z",
          "fill": "#3259B4"
        }
      ],
      [
        "path",
        {
          "d": "M142 205L142 445L232 423L232 228Z",
          "fill": "#3C8CFF"
        }
      ],
      [
        "path",
        {
          "d": "M380 146L291 169L291 364L380 387Z",
          "fill": "#00C8D2"
        }
      ],
      [
        "path",
        {
          "d": "M435.5 0L435.5 457L524 434L524 23Z",
          "fill": "#78E6DD"
        }
      ]
    ]
  },
  "siliconflow": {
    "kind": "svg",
    "viewBox": "20 -20 151 151",
    "nodes": [
      [
        "path",
        {
          "d": "M161.05,22L99.21,22C95.79,22,93.03,24.77,93.03,28.18L93.03,46.730000000000004C93.03,50.15,90.26,52.91,86.85,52.91L31.18,52.91C27.759999999999998,52.91,25,55.68,25,59.09L25,83.83C25,87.25,27.77,90.01,31.18,90.01L93.02,90.01C96.44,90.01,99.2,87.24,99.2,83.83L99.2,65.28C99.2,61.86,101.97,59.1,105.38,59.1L161.04,59.1C164.46,59.1,167.22,56.33,167.22,52.92L167.22,28.18C167.22,24.759999999999998,164.45,22,161.04,22L161.05,22Z",
          "fill": "#6E29F5"
        }
      ]
    ]
  },
  "cohere": {
    "kind": "svg",
    "viewBox": "-30.4762 -30.4762 380.9524 380.9524",
    "nodes": [
      [
        "path",
        {
          "d": "M103.674 190.529C112.287 190.529 129.42 190.057 153.103 180.306C180.701 168.944 235.606 148.318 275.213 127.132C302.914 112.314 315.056 92.7152 315.056 66.3235C315.057 29.6942 285.364 1.22111e-08 248.733 1.22111e-08H95.2642C42.6517 -0.000833323 0 42.6509 0 95.2644C0 147.878 39.9342 190.529 103.674 190.529Z",
          "fill": "#355146"
        }
      ],
      [
        "path",
        {
          "d": "M129.628 256.164C129.628 230.373 145.154 207.12 168.974 197.233L217.306 177.175C266.191 156.886 320 192.813 320 245.742C320 286.752 286.751 319.992 245.742 319.981L193.414 319.966C158.183 319.957 129.628 291.394 129.628 256.163V256.164Z",
          "fill": "#D18EE2"
        }
      ],
      [
        "path",
        {
          "d": "M54.9175 203.053H54.9167C24.5867 203.053 0 227.641 0 257.971V265.084C0 295.413 24.5867 320 54.9167 320H54.9175C85.2467 320 109.834 295.413 109.834 265.084V257.971C109.834 227.641 85.2475 203.053 54.9175 203.053Z",
          "fill": "#FF7759"
        }
      ]
    ]
  },
  "together": {
    "kind": "svg",
    "viewBox": "-10 -26.25 505 505",
    "nodes": [
      [
        "path",
        {
          "d": "M468.72,60.67C435.25,2.69,361.11-17.18,303.12,16.3c-37.3,21.54-58.82,59.62-60.52,99.69l121.15.16v10.39h-121.15c.78,18.94,6.02,37.81,16.15,55.36,33.48,57.98,107.62,77.85,165.6,44.37,57.98-33.48,77.85-107.62,44.37-165.6Z",
          "fill": "#EF2CC1"
        }
      ],
      [
        "path",
        {
          "d": "M16.26,60.63C-17.21,118.61,2.65,192.76,60.63,226.23c37.3,21.54,81.04,21.13,116.59,2.57l-60.44-105,9-5.18,60.57,104.91c16.01-10.14,29.74-24.12,39.87-41.67,33.48-57.98,13.61-132.12-44.37-165.6C123.88-17.21,49.74,2.65,16.26,60.63Z",
          "fill": "#CAAEF5"
        }
      ],
      [
        "path",
        {
          "d": "M242.46,452.5c66.95,0,121.23-54.27,121.23-121.23,0-43.07-22.22-80.75-56.07-102.25l-60.71,104.84-8.99-5.21,60.57-104.91c-16.79-8.79-35.75-13.7-56.02-13.7-66.95,0-121.23,54.27-121.23,121.23,0,66.95,54.27,121.23,121.23,121.23Z",
          "fill": "#FC4C02"
        }
      ]
    ]
  },
  "huggingface": {
    "kind": "svg",
    "viewBox": "-4.9671 -8.7758 104.8393 104.8393",
    "nodes": [
      [
        "path",
        {
          "d": "M47.21 76.5a34.75 34.75 0 1 0 0-69.5 34.75 34.75 0 0 0 0 69.5Z",
          "fill": "#FFD21E"
        }
      ],
      [
        "path",
        {
          "d": "M81.96 41.75a34.75 34.75 0 1 0-69.5 0 34.75 34.75 0 0 0 69.5 0Zm-73.5 0a38.75 38.75 0 1 1 77.5 0 38.75 38.75 0 0 1-77.5 0Z",
          "fill": "#FF9D0B"
        }
      ],
      [
        "path",
        {
          "d": "M58.5 32.3c1.28.44 1.78 3.06 3.07 2.38a5 5 0 1 0-6.76-2.07c.61 1.15 2.55-.72 3.7-.32ZM34.95 32.3c-1.28.44-1.79 3.06-3.07 2.38a5 5 0 1 1 6.76-2.07c-.61 1.15-2.56-.72-3.7-.32Z",
          "fill": "#3A3B45"
        }
      ],
      [
        "path",
        {
          "d": "M46.96 56.29c9.83 0 13-8.76 13-13.26 0-2.34-1.57-1.6-4.09-.36-2.33 1.15-5.46 2.74-8.9 2.74-7.19 0-13-6.88-13-2.38s3.16 13.26 13 13.26Z",
          "fill": "#FF323D"
        }
      ],
      [
        "path",
        {
          "d": "M39.43 54a8.7 8.7 0 0 1 5.3-4.49c.4-.12.81.57 1.24 1.28.4.68.82 1.37 1.24 1.37.45 0 .9-.68 1.33-1.35.45-.7.89-1.38 1.32-1.25a8.61 8.61 0 0 1 5 4.17c3.73-2.94 5.1-7.74 5.1-10.7 0-2.34-1.57-1.6-4.09-.36l-.14.07c-2.31 1.15-5.39 2.67-8.77 2.67s-6.45-1.52-8.77-2.67c-2.6-1.29-4.23-2.1-4.23.29 0 3.05 1.46 8.06 5.47 10.97Z",
          "fill": "#3A3B45",
          "fillRule": "evenodd",
          "clipRule": "evenodd"
        }
      ],
      [
        "path",
        {
          "d": "M70.71 37a3.25 3.25 0 1 0 0-6.5 3.25 3.25 0 0 0 0 6.5ZM24.21 37a3.25 3.25 0 1 0 0-6.5 3.25 3.25 0 0 0 0 6.5ZM17.52 48c-1.62 0-3.06.66-4.07 1.87a5.97 5.97 0 0 0-1.33 3.76 7.1 7.1 0 0 0-1.94-.3c-1.55 0-2.95.59-3.94 1.66a5.8 5.8 0 0 0-.8 7 5.3 5.3 0 0 0-1.79 2.82c-.24.9-.48 2.8.8 4.74a5.22 5.22 0 0 0-.37 5.02c1.02 2.32 3.57 4.14 8.52 6.1 3.07 1.22 5.89 2 5.91 2.01a44.33 44.33 0 0 0 10.93 1.6c5.86 0 10.05-1.8 12.46-5.34 3.88-5.69 3.33-10.9-1.7-15.92-2.77-2.78-4.62-6.87-5-7.77-.78-2.66-2.84-5.62-6.25-5.62a5.7 5.7 0 0 0-4.6 2.46c-1-1.26-1.98-2.25-2.86-2.82A7.4 7.4 0 0 0 17.52 48Zm0 4c.51 0 1.14.22 1.82.65 2.14 1.36 6.25 8.43 7.76 11.18.5.92 1.37 1.31 2.14 1.31 1.55 0 2.75-1.53.15-3.48-3.92-2.93-2.55-7.72-.68-8.01.08-.02.17-.02.24-.02 1.7 0 2.45 2.93 2.45 2.93s2.2 5.52 5.98 9.3c3.77 3.77 3.97 6.8 1.22 10.83-1.88 2.75-5.47 3.58-9.16 3.58-3.81 0-7.73-.9-9.92-1.46-.11-.03-13.45-3.8-11.76-7 .28-.54.75-.76 1.34-.76 2.38 0 6.7 3.54 8.57 3.54.41 0 .7-.17.83-.6.79-2.85-12.06-4.05-10.98-8.17.2-.73.71-1.02 1.44-1.02 3.14 0 10.2 5.53 11.68 5.53.11 0 .2-.03.24-.1.74-1.2.33-2.04-4.9-5.2-5.21-3.16-8.88-5.06-6.8-7.33.24-.26.58-.38 1-.38 3.17 0 10.66 6.82 10.66 6.82s2.02 2.1 3.25 2.1c.28 0 .52-.1.68-.38.86-1.46-8.06-8.22-8.56-11.01-.34-1.9.24-2.85 1.31-2.85Z",
          "fill": "#FF9D0B"
        }
      ],
      [
        "path",
        {
          "d": "M38.6 76.69c2.75-4.04 2.55-7.07-1.22-10.84-3.78-3.77-5.98-9.3-5.98-9.3s-.82-3.2-2.69-2.9c-1.87.3-3.24 5.08.68 8.01 3.91 2.93-.78 4.92-2.29 2.17-1.5-2.75-5.62-9.82-7.76-11.18-2.13-1.35-3.63-.6-3.13 2.2.5 2.79 9.43 9.55 8.56 11-.87 1.47-3.93-1.71-3.93-1.71s-9.57-8.71-11.66-6.44c-2.08 2.27 1.59 4.17 6.8 7.33 5.23 3.16 5.64 4 4.9 5.2-.75 1.2-12.28-8.53-13.36-4.4-1.08 4.11 11.77 5.3 10.98 8.15-.8 2.85-9.06-5.38-10.74-2.18-1.7 3.21 11.65 6.98 11.76 7.01 4.3 1.12 15.25 3.49 19.08-2.12Z",
          "fill": "#FFD21E"
        }
      ],
      [
        "path",
        {
          "d": "M77.4 48c1.62 0 3.07.66 4.07 1.87a5.97 5.97 0 0 1 1.33 3.76 7.1 7.1 0 0 1 1.95-.3c1.55 0 2.95.59 3.94 1.66a5.8 5.8 0 0 1 .8 7 5.3 5.3 0 0 1 1.78 2.82c.24.9.48 2.8-.8 4.74a5.22 5.22 0 0 1 .37 5.02c-1.02 2.32-3.57 4.14-8.51 6.1-3.08 1.22-5.9 2-5.92 2.01a44.33 44.33 0 0 1-10.93 1.6c-5.86 0-10.05-1.8-12.46-5.34-3.88-5.69-3.33-10.9 1.7-15.92 2.78-2.78 4.63-6.87 5.01-7.77.78-2.66 2.83-5.62 6.24-5.62a5.7 5.7 0 0 1 4.6 2.46c1-1.26 1.98-2.25 2.87-2.82A7.4 7.4 0 0 1 77.4 48Zm0 4c-.51 0-1.13.22-1.82.65-2.13 1.36-6.25 8.43-7.76 11.18a2.43 2.43 0 0 1-2.14 1.31c-1.54 0-2.75-1.53-.14-3.48 3.91-2.93 2.54-7.72.67-8.01a1.54 1.54 0 0 0-.24-.02c-1.7 0-2.45 2.93-2.45 2.93s-2.2 5.52-5.97 9.3c-3.78 3.77-3.98 6.8-1.22 10.83 1.87 2.75 5.47 3.58 9.15 3.58 3.82 0 7.73-.9 9.93-1.46.1-.03 13.45-3.8 11.76-7-.29-.54-.75-.76-1.34-.76-2.38 0-6.71 3.54-8.57 3.54-.42 0-.71-.17-.83-.6-.8-2.85 12.05-4.05 10.97-8.17-.19-.73-.7-1.02-1.44-1.02-3.14 0-10.2 5.53-11.68 5.53-.1 0-.19-.03-.23-.1-.74-1.2-.34-2.04 4.88-5.2 5.23-3.16 8.9-5.06 6.8-7.33-.23-.26-.57-.38-.98-.38-3.18 0-10.67 6.82-10.67 6.82s-2.02 2.1-3.24 2.1a.74.74 0 0 1-.68-.38c-.87-1.46 8.05-8.22 8.55-11.01.34-1.9-.24-2.85-1.31-2.85Z",
          "fill": "#FF9D0B"
        }
      ],
      [
        "path",
        {
          "d": "M56.33 76.69c-2.75-4.04-2.56-7.07 1.22-10.84 3.77-3.77 5.97-9.3 5.97-9.3s.82-3.2 2.7-2.9c1.86.3 3.23 5.08-.68 8.01-3.92 2.93.78 4.92 2.28 2.17 1.51-2.75 5.63-9.82 7.76-11.18 2.13-1.35 3.64-.6 3.13 2.2-.5 2.79-9.42 9.55-8.55 11 .86 1.47 3.92-1.71 3.92-1.71s9.58-8.71 11.66-6.44c2.08 2.27-1.58 4.17-6.8 7.33-5.23 3.16-5.63 4-4.9 5.2.75 1.2 12.28-8.53 13.36-4.4 1.08 4.11-11.76 5.3-10.97 8.15.8 2.85 9.05-5.38 10.74-2.18 1.69 3.21-11.65 6.98-11.76 7.01-4.31 1.12-15.26 3.49-19.08-2.12Z",
          "fill": "#FFD21E"
        }
      ]
    ]
  },
  "xiaomi": {
    "kind": "svg",
    "viewBox": "13 13 486 486",
    "nodes": [
      [
        "path",
        {
          "d": "M499.00 256.00C499.00 268.35 498.88 283.10 498.64 293.05C498.40 302.99 498.04 308.72 497.56 315.67C497.09 322.61 496.49 328.72 495.77 334.73C495.05 340.73 494.22 346.28 493.26 351.67C492.30 357.06 491.23 362.15 490.03 367.09C488.84 372.03 487.52 376.73 486.09 381.29C484.65 385.85 483.10 390.21 481.43 394.44C479.75 398.67 477.96 402.73 476.05 406.66C474.14 410.59 472.11 414.37 469.96 418.02C467.81 421.67 465.54 425.18 463.14 428.56C460.75 431.95 458.24 435.20 455.61 438.33C452.97 441.46 450.22 444.46 447.34 447.34C444.46 450.22 441.46 452.97 438.33 455.61C435.20 458.24 431.95 460.75 428.56 463.14C425.18 465.54 421.67 467.81 418.02 469.96C414.37 472.11 410.59 474.14 406.66 476.05C402.73 477.96 398.67 479.75 394.44 481.43C390.21 483.10 385.85 484.65 381.29 486.09C376.73 487.52 372.03 488.84 367.09 490.03C362.15 491.23 357.06 492.30 351.67 493.26C346.28 494.22 340.73 495.05 334.73 495.77C328.72 496.49 322.61 497.09 315.67 497.56C308.72 498.04 302.99 498.40 293.05 498.64C283.10 498.88 268.35 499.00 256.00 499.00C243.65 499.00 228.90 498.88 218.95 498.64C209.01 498.40 203.28 498.04 196.33 497.56C189.39 497.09 183.28 496.49 177.27 495.77C171.27 495.05 165.72 494.22 160.33 493.26C154.94 492.30 149.85 491.23 144.91 490.03C139.97 488.84 135.27 487.52 130.71 486.09C126.15 484.65 121.79 483.10 117.56 481.43C113.33 479.75 109.27 477.96 105.34 476.05C101.41 474.14 97.63 472.11 93.98 469.96C90.33 467.81 86.82 465.54 83.44 463.14C80.05 460.75 76.80 458.24 73.67 455.61C70.54 452.97 67.54 450.22 64.66 447.34C61.78 444.46 59.03 441.46 56.39 438.33C53.76 435.20 51.25 431.95 48.86 428.56C46.46 425.18 44.19 421.67 42.04 418.02C39.89 414.37 37.86 410.59 35.95 406.66C34.04 402.73 32.25 398.67 30.57 394.44C28.90 390.21 27.35 385.85 25.91 381.29C24.48 376.73 23.16 372.03 21.97 367.09C20.77 362.15 19.70 357.06 18.74 351.67C17.78 346.28 16.95 340.73 16.23 334.73C15.51 328.72 14.91 322.61 14.44 315.67C13.96 308.72 13.60 302.99 13.36 293.05C13.12 283.10 13.00 268.35 13.00 256.00C13.00 243.65 13.12 228.90 13.36 218.95C13.60 209.01 13.96 203.28 14.44 196.33C14.91 189.39 15.51 183.28 16.23 177.27C16.95 171.27 17.78 165.72 18.74 160.33C19.70 154.94 20.77 149.85 21.97 144.91C23.16 139.97 24.48 135.27 25.91 130.71C27.35 126.15 28.90 121.79 30.57 117.56C32.25 113.33 34.04 109.27 35.95 105.34C37.86 101.41 39.89 97.63 42.04 93.98C44.19 90.33 46.46 86.82 48.86 83.44C51.25 80.05 53.76 76.80 56.39 73.67C59.03 70.54 61.78 67.54 64.66 64.66C67.54 61.78 70.54 59.03 73.67 56.39C76.80 53.76 80.05 51.25 83.44 48.86C86.82 46.46 90.33 44.19 93.98 42.04C97.63 39.89 101.41 37.86 105.34 35.95C109.27 34.04 113.33 32.25 117.56 30.57C121.79 28.90 126.15 27.35 130.71 25.91C135.27 24.48 139.97 23.16 144.91 21.97C149.85 20.77 154.94 19.70 160.33 18.74C165.72 17.78 171.27 16.95 177.27 16.23C183.28 15.51 189.39 14.91 196.33 14.44C203.28 13.96 209.01 13.60 218.95 13.36C228.90 13.12 243.65 13.00 256.00 13.00C268.35 13.00 283.10 13.12 293.05 13.36C302.99 13.60 308.72 13.96 315.67 14.44C322.61 14.91 328.72 15.51 334.73 16.23C340.73 16.95 346.28 17.78 351.67 18.74C357.06 19.70 362.15 20.77 367.09 21.97C372.03 23.16 376.73 24.48 381.29 25.91C385.85 27.35 390.21 28.90 394.44 30.57C398.67 32.25 402.73 34.04 406.66 35.95C410.59 37.86 414.37 39.89 418.02 42.04C421.67 44.19 425.18 46.46 428.56 48.86C431.95 51.25 435.20 53.76 438.33 56.39C441.46 59.03 444.46 61.78 447.34 64.66C450.22 67.54 452.97 70.54 455.61 73.67C458.24 76.80 460.75 80.05 463.14 83.44C465.54 86.82 467.81 90.33 469.96 93.98C472.11 97.63 474.14 101.41 476.05 105.34C477.96 109.27 479.75 113.33 481.43 117.56C483.10 121.79 484.65 126.15 486.09 130.71C487.52 135.27 488.84 139.97 490.03 144.91C491.23 149.85 492.30 154.94 493.26 160.33C494.22 165.72 495.05 171.27 495.77 177.27C496.49 183.28 497.09 189.39 497.56 196.33C498.04 203.28 498.40 209.01 498.64 218.95C498.88 228.90 499.00 243.65 499.00 256.00Z",
          "fill": "#FF6900"
        }
      ],
      [
        "g",
        {
          "transform": "translate(255 256.5) scale(0.98) translate(-256 -256) scale(9.67553)"
        },
        [
          "g",
          {
            "transform": "translate(-9.6659 -106.33)"
          },
          [
            "g",
            {
              "transform": "matrix(.35278 0 0 -.35278 -186.45 261.78)"
            },
            [
              "g",
              {
                "transform": "matrix(1.4354 0 0 1.4355 -242.08 -126.56)",
                "fill": "#FFFFFF"
              },
              [
                "path",
                {
                  "d": "m637.87 362.27h-8.221c-0.352 0-0.637-0.28-0.637-0.625v-37.509c0-0.342 0.285-0.622 0.637-0.622h8.221c0.349 0 0.638 0.28 0.638 0.622v37.509c0 0.345-0.289 0.625-0.638 0.625"
                }
              ],
              [
                "path",
                {
                  "d": "m609.8 362.27h-31.315c-0.352 0-0.635-0.28-0.635-0.625v-37.509c0-0.342 0.283-0.622 0.635-0.622h8.223c0.35 0 0.64 0.28 0.64 0.622v29.439c0 0.34 0.283 0.622 0.635 0.622h17.713c4.981 0 6.395-3.815 6.395-6.276v-23.785c0-0.342 0.286-0.622 0.638-0.622h8.218c0.35 0 0.637 0.28 0.637 0.622v26.609c0 2.195-0.264 5.351-3.096 8.129-2.963 2.9-5.666 3.396-8.688 3.396"
                }
              ],
              [
                "path",
                {
                  "d": "m604.04 347.33h-8.633c-0.352 0-0.641-0.28-0.641-0.623v-22.574c0-0.341 0.289-0.621 0.641-0.621h8.633c0.349 0 0.635 0.28 0.635 0.621v22.574c0 0.343-0.286 0.623-0.635 0.623"
                }
              ]
            ]
          ]
        ]
      ]
    ]
  },
  "stepfun": {
    "kind": "svg",
    "viewBox": "-8.0458 -8.0515 100.5729 100.5729",
    "nodes": [
      [
        "defs",
        null,
        [
          "radialGradient",
          {
            "id": "r",
            "cx": "25.5",
            "cy": "102.67",
            "fx": "25.5",
            "fy": "102.67",
            "r": "51.59",
            "gradientTransform": "translate(-112.31 94.12) rotate(-75.81) scale(1 1.32)",
            "gradientUnits": "userSpaceOnUse"
          },
          [
            "stop",
            {
              "offset": ".4",
              "stopColor": "#3AA0F8"
            }
          ],
          [
            "stop",
            {
              "offset": ".52",
              "stopColor": "#38A1F6",
              "stopOpacity": ".68"
            }
          ],
          [
            "stop",
            {
              "offset": ".69",
              "stopColor": "#37A3F5",
              "stopOpacity": ".3"
            }
          ],
          [
            "stop",
            {
              "offset": "1",
              "stopColor": "#36A5F4",
              "stopOpacity": "0"
            }
          ]
        ],
        [
          "linearGradient",
          {
            "id": "l",
            "x1": "25.05",
            "y1": "3.65",
            "x2": "59.41",
            "y2": "80.82",
            "gradientUnits": "userSpaceOnUse"
          },
          [
            "stop",
            {
              "offset": "0",
              "stopColor": "#B2FF8B"
            }
          ],
          [
            "stop",
            {
              "offset": ".3",
              "stopColor": "#B2FF8B",
              "stopOpacity": "0"
            }
          ]
        ]
      ],
      [
        "path",
        {
          "d": "m42.23,0C18.91,0,0,18.91,0,42.23s18.91,42.23,42.23,42.23,42.23-18.91,42.23-42.23S65.56,0,42.23,0Zm-11.35,69.03h-15.44v-15.44h15.44v15.44Zm19.07,0h-15.44v-15.44h15.44v15.44Zm0-19.08h-15.44v-15.44h15.44v15.44Zm0-19.07h-15.44v-15.44h15.44v15.44Zm19.07,0h-15.44v-15.44h15.44v15.44Z",
          "fill": "#00F5E6"
        }
      ],
      [
        "path",
        {
          "d": "m47.24.3C24.08-2.46,3.07,14.07.3,37.23c-2.76,23.16,13.77,44.17,36.92,46.94,23.16,2.76,44.17-13.77,46.94-36.92C86.93,24.08,70.4,3.07,47.24.3Zm-16.36,68.73h-15.44v-15.44h15.44v15.44Zm19.07,0h-15.44v-15.44h15.44v15.44Zm0-19.08h-15.44v-15.44h15.44v15.44Zm0-19.07h-15.44v-15.44h15.44v15.44Zm19.07,0h-15.44v-15.44h15.44v15.44Z",
          "fill": "url(#r)"
        }
      ],
      [
        "path",
        {
          "d": "m47.24.3C24.08-2.46,3.07,14.07.3,37.23c-2.76,23.16,13.77,44.17,36.92,46.94,23.16,2.76,44.17-13.77,46.94-36.92C86.93,24.08,70.4,3.07,47.24.3Zm-16.36,68.73h-15.44v-15.44h15.44v15.44Zm19.07,0h-15.44v-15.44h15.44v15.44Zm0-19.08h-15.44v-15.44h15.44v15.44Zm0-19.07h-15.44v-15.44h15.44v15.44Zm19.07,0h-15.44v-15.44h15.44v15.44Z",
          "fill": "url(#l)"
        }
      ]
    ]
  },
  "hunyuan": {
    "kind": "svg",
    "viewBox": "0.2288 0 30 30",
    "nodes": [
      [
        "defs",
        null,
        [
          "clipPath",
          {
            "id": "c"
          },
          [
            "path",
            {
              "d": "M15.2326 30C23.4642 30 30.1372 23.2843 30.1372 15C30.1372 6.71573 23.4642 0 15.2326 0C7.00111 0 0.328125 6.71573 0.328125 15C0.328125 23.2843 7.00111 30 15.2326 30Z"
            }
          ]
        ]
      ],
      [
        "path",
        {
          "d": "M15.2287 30C23.4603 30 30.1333 23.2843 30.1333 15C30.1333 6.71573 23.4603 0 15.2287 0C6.9972 0 0.324219 6.71573 0.324219 15C0.324219 23.2843 6.9972 30 15.2287 30Z",
          "fill": "#B3DDF2"
        }
      ],
      [
        "path",
        {
          "d": "M15.2318 29.9966C19.3467 29.9966 22.6824 26.6395 22.6824 22.4983C22.6824 18.3571 19.3467 15 15.2318 15C11.117 15 7.78125 18.3571 7.78125 22.4983C7.78125 26.6395 11.117 29.9966 15.2318 29.9966Z",
          "fill": "#0053E0"
        }
      ],
      [
        "g",
        {
          "clipPath": "url(#c)"
        },
        [
          "path",
          {
            "d": "M15.2324 30L30.137 30L30.137 1.14441e-05L15.2324 1.14441e-05L15.2324 30Z",
            "fill": "#0053E0"
          }
        ]
      ],
      [
        "path",
        {
          "d": "M15.2318 14.9966C19.3467 14.9966 22.6824 11.6395 22.6824 7.49831C22.6824 3.35711 19.3467 0 15.2318 0C11.117 0 7.78125 3.35711 7.78125 7.49831C7.78125 11.6395 11.117 14.9966 15.2318 14.9966Z",
          "fill": "#B3DDF2"
        }
      ],
      [
        "path",
        {
          "d": "M15.3712 0.00674309C18.5069 0.0842886 21.0228 2.66015 21.0228 5.83277C21.0228 8.50977 19.2271 10.8328 16.6007 11.5037C16.6007 11.5037 16.6241 11.5003 16.6576 11.4936C14.4097 11.9757 12.7246 13.9852 12.7246 16.3924C12.7246 19.1605 14.9524 21.4026 17.7028 21.4026C18.4164 21.4026 19.3879 21.234 20.001 20.9609C23.9675 19.3493 26.47 15.4552 26.47 10.8867C26.47 4.87188 21.6258 0 15.6559 0C15.5588 0 15.465 0.00337154 15.3712 0.00674309ZM16.9491 11.443C16.9491 11.443 16.9591 11.443 16.9625 11.443C16.9591 11.443 16.9524 11.443 16.9491 11.443Z",
          "fill": "#2AB9FF"
        }
      ],
      [
        "path",
        {
          "d": "M4.20222 18.9028C4.20222 15.8718 5.4116 13.124 7.36805 11.1213V11.1145C7.87726 10.5549 8.19217 9.81313 8.19217 8.99384C8.19217 7.2575 6.79518 5.85156 5.06989 5.85156C3.87056 5.85156 2.82868 6.53599 2.30607 7.53733C1.04979 9.73558 0.326172 12.2811 0.326172 15.0019C0.326172 23.0936 6.69468 29.685 14.6645 29.9884C8.83873 29.6917 4.20222 24.8435 4.20222 18.9028ZM2.16537 7.84752C2.15532 7.87112 2.14862 7.89135 2.14192 7.91495C2.14862 7.89135 2.15867 7.87112 2.16537 7.84752Z",
          "fill": "#0053E0"
        }
      ],
      [
        "path",
        {
          "d": "M14.668 29.9844C14.8556 29.9945 15.0465 29.9979 15.2341 29.9979C15.0432 29.9979 14.8556 29.9911 14.668 29.9844Z",
          "fill": "#0053E0"
        }
      ],
      [
        "path",
        {
          "d": "M15.3756 0.0078125C18.5113 0.085358 21.0272 2.66122 21.0272 5.83384C21.0272 8.51084 19.2014 10.8372 16.6051 11.5048C14.6285 11.9667 13.1679 13.5344 12.8262 15.4023C12.8262 15.4023 13.8948 15.0044 15.2148 15.0044C15.2148 15.0044 15.2081 15.0044 15.2047 15.0044C15.2148 15.0044 15.2215 15.0044 15.2315 15.0044C19.3488 15.0044 22.6821 11.6464 22.6821 7.50612C22.6821 3.36587 19.4225 0.085358 15.3756 0.0078125Z",
          "fill": "#ECECEE"
        }
      ]
    ]
  },
  "tencent": {
    "kind": "image",
    "src": "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAACAAAAAgCAYAAABzenr0AAAAAXNSR0IArs4c6QAAAARnQU1BAACxjwv8YQUAAAAJcEhZcwAACxIAAAsSAdLdfvwAAALRSURBVFhHxdbPS1RRFAfwJ/RDWykRogxC5DYRjEJqFS0l3RQFLooWWSNvU9Re7Z8omha3zF01i4iCKIfg1SIXtsh8NVL20xEKYUqZ8fQ9vnP1zps7vZlRXl/4bO4959zrzHuqQ0T/lXUxTtbFOFkX41RbXGqCc3APvkABivANHgDv7ZLqLY5Lg/AVKMIPOCtdWxCXtkNKhof9gXxoTbsJ22TKJuLSLWMoew8XISEVXJOAJHwAszYlFXXGpdOhgTegUXbLw3vlFx6U3Rrj0g7gB00Pui47/45LDWBegh/QnbJbQ4KHTg/5CE2yE53gbcnCW3gGh2Wnhrh0F/QFLstq9eFPoq54fheMOuPfX8IbJ5V77Tz8dA1r7VIRHUXtcAXuw3NIwyh0SYUlnt8CE0AVrMAIVH61FF5ZRSOwAlTBBLRIh8Tz22AGbAeHPYXd0rkRhd+Aih7JIVFmoC1o9PwGyMhwtgq3oQ+64RRMgnmJWdgXDEAU7YFXMlybhJPQDX2gYBX0fgbwnHj+gDG4AP0ydiPBJS9BEXTt1NpecPi0DNWuQvlDqKgfClLDBnh42hg6JqX28OU8Pw/z0IkBCZg1BhbhjFTbo2jMqE/z0EXQF+iQssrx/B7gw/eCbwzjB++EVFWOog6jZ5EH6sOXpSQ6ivgC88YgPvy47EZH0fJ6Lw5eMi7RLCWVo2g/fF4foPDXUNEx2Y2Oomajd4kvYL4BQ1JmT3D4QskARUdlt7ooGjL6M3yBYeMCOeiU0tIoOgQ/jeZfa2u1JPjqctLPhvkCjTAnF2ALkIRWaePGI8AH6kb+FA7KbnQUtUJS+vSMOZA/7Z7fC/x66UtoeedFdtq5U+TvWTcyfoj406hGuJfxWm9wuI7nH4CscTjh8HfOeOF3qHmzstAjp4YSfB3n4QkOn7L85PXij/4xXIDSf05s/6vHyboYJ+tinKyLcbIuxoecv7DBAQ5CFeaJAAAAAElFTkSuQmCC"
  },
  "yi": {
    "kind": "svg",
    "viewBox": "88 96 424 424",
    "nodes": [
      [
        "rect",
        {
          "x": "409.733",
          "y": "340.032",
          "width": "42.3862",
          "height": "151.648",
          "rx": "21.1931",
          "fill": "currentColor"
        }
      ],
      [
        "path",
        {
          "d": "M422.005 133.354C413.089 125.771 399.714 126.851 392.131 135.768L273.699 275.021C270.643 278.614 268.994 282.932 268.698 287.302C268.532 288.371 268.446 289.466 268.446 290.581V468.603C268.446 480.308 277.934 489.796 289.639 489.796C301.344 489.796 310.832 480.308 310.832 468.603V296.784L424.419 163.228C432.002 154.312 430.921 140.937 422.005 133.354Z",
          "fillRule": "evenodd",
          "clipRule": "evenodd",
          "fill": "currentColor"
        }
      ],
      [
        "rect",
        {
          "x": "113.972",
          "y": "134.25",
          "width": "42.3862",
          "height": "174.745",
          "rx": "21.1931",
          "transform": "rotate(-39.3441 113.972 134.25)",
          "fill": "currentColor"
        }
      ],
      [
        "circle",
        {
          "cx": "460.126",
          "cy": "279.278",
          "r": "25.9027",
          "fill": "#00DD20"
        }
      ]
    ]
  },
  "cerebras": {
    "kind": "image",
    "src": "data:image/png;base64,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",
    "darkSrc": "data:image/png;base64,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"
  },
  "lmstudio": {
    "kind": "svg",
    "viewBox": "0 0 512 512",
    "nodes": [
      [
        "defs",
        null,
        [
          "linearGradient",
          {
            "id": "g",
            "x1": "-219.792",
            "y1": "229.426",
            "x2": "239.06",
            "y2": "702.601",
            "gradientUnits": "userSpaceOnUse"
          },
          [
            "stop",
            {
              "stopColor": "#6E7EF3"
            }
          ],
          [
            "stop",
            {
              "offset": "1",
              "stopColor": "#4F13BE"
            }
          ]
        ]
      ],
      [
        "path",
        {
          "d": "M0 179.2C0 116.474 0 85.1112 12.2073 61.1531C22.9451 40.0789 40.0789 22.9451 61.1531 12.2073C85.1112 0 116.474 0 179.2 0H332.8C395.526 0 426.889 0 450.847 12.2073C471.921 22.9451 489.055 40.0789 499.793 61.1531C512 85.1112 512 116.474 512 179.2V332.8C512 395.526 512 426.889 499.793 450.847C489.055 471.921 471.921 489.055 450.847 499.793C426.889 512 395.526 512 332.8 512H179.2C116.474 512 85.1112 512 61.1531 499.793C40.0789 489.055 22.9451 471.921 12.2073 450.847C0 426.889 0 395.526 0 332.8V179.2Z",
          "fill": "url(#g)"
        }
      ],
      [
        "rect",
        {
          "x": "128",
          "y": "84",
          "width": "224",
          "height": "44",
          "rx": "22",
          "fill": "#FFFFFF",
          "opacity": "0.25"
        }
      ],
      [
        "rect",
        {
          "x": "64",
          "y": "84",
          "width": "224",
          "height": "44",
          "rx": "22",
          "fill": "#FFFFFF"
        }
      ],
      [
        "rect",
        {
          "x": "224",
          "y": "144",
          "width": "224",
          "height": "44",
          "rx": "22",
          "fill": "#FFFFFF",
          "opacity": "0.25"
        }
      ],
      [
        "rect",
        {
          "x": "160",
          "y": "144",
          "width": "224",
          "height": "44",
          "rx": "22",
          "fill": "#FFFFFF"
        }
      ],
      [
        "rect",
        {
          "x": "168",
          "y": "204",
          "width": "224",
          "height": "44",
          "rx": "22",
          "fill": "#FFFFFF",
          "opacity": "0.25"
        }
      ],
      [
        "rect",
        {
          "x": "104",
          "y": "204",
          "width": "224",
          "height": "44",
          "rx": "22",
          "fill": "#FFFFFF"
        }
      ],
      [
        "rect",
        {
          "x": "112",
          "y": "264",
          "width": "224",
          "height": "44",
          "rx": "22",
          "fill": "#FFFFFF",
          "opacity": "0.25"
        }
      ],
      [
        "rect",
        {
          "x": "48",
          "y": "264",
          "width": "224",
          "height": "44",
          "rx": "22",
          "fill": "#FFFFFF"
        }
      ],
      [
        "rect",
        {
          "x": "176",
          "y": "324",
          "width": "224",
          "height": "44",
          "rx": "22",
          "fill": "#FFFFFF",
          "opacity": "0.25"
        }
      ],
      [
        "rect",
        {
          "x": "112",
          "y": "324",
          "width": "224",
          "height": "44",
          "rx": "22",
          "fill": "#FFFFFF"
        }
      ],
      [
        "rect",
        {
          "x": "304",
          "y": "384",
          "width": "152",
          "height": "44",
          "rx": "22",
          "fill": "#FFFFFF",
          "opacity": "0.25"
        }
      ],
      [
        "rect",
        {
          "x": "240",
          "y": "384",
          "width": "152",
          "height": "44",
          "rx": "22",
          "fill": "#FFFFFF"
        }
      ]
    ]
  },
  "azure": {
    "kind": "svg",
    "viewBox": "0 0 18 18",
    "nodes": [
      [
        "defs",
        null,
        [
          "linearGradient",
          {
            "id": "g1",
            "x1": "10.91",
            "y1": "13.66",
            "x2": "13.62",
            "y2": "13.66",
            "gradientTransform": "translate(0 20) scale(1 -1)",
            "gradientUnits": "userSpaceOnUse"
          },
          [
            "stop",
            {
              "offset": "0",
              "stopColor": "#302EC9"
            }
          ],
          [
            "stop",
            {
              "offset": ".25",
              "stopColor": "#0A0B7E"
            }
          ],
          [
            "stop",
            {
              "offset": ".61",
              "stopColor": "#282AC4"
            }
          ],
          [
            "stop",
            {
              "offset": ".85",
              "stopColor": "#A7A6F7"
            }
          ],
          [
            "stop",
            {
              "offset": "1",
              "stopColor": "#FFFFFF"
            }
          ]
        ],
        [
          "linearGradient",
          {
            "id": "g2",
            "x1": "12.26",
            "y1": "8.32",
            "x2": "12.26",
            "y2": "18.23",
            "gradientTransform": "translate(0 20) scale(1 -1)",
            "gradientUnits": "userSpaceOnUse"
          },
          [
            "stop",
            {
              "offset": ".02",
              "stopColor": "#201BA6"
            }
          ],
          [
            "stop",
            {
              "offset": ".64",
              "stopColor": "#2D29C7"
            }
          ],
          [
            "stop",
            {
              "offset": "1",
              "stopColor": "#201BA6"
            }
          ]
        ],
        [
          "linearGradient",
          {
            "id": "g3",
            "x1": "14.19",
            "y1": "8.27",
            "x2": "14.19",
            "y2": "14.47",
            "gradientTransform": "translate(0 20) scale(1 -1)",
            "gradientUnits": "userSpaceOnUse"
          },
          [
            "stop",
            {
              "offset": "0",
              "stopColor": "#3530C3"
            }
          ],
          [
            "stop",
            {
              "offset": ".5",
              "stopColor": "#6D71D1"
            }
          ],
          [
            "stop",
            {
              "offset": "1",
              "stopColor": "#E3E4FF"
            }
          ]
        ],
        [
          "linearGradient",
          {
            "id": "g4",
            "x1": "6.51",
            "y1": "3",
            "x2": "6.51",
            "y2": "19.15",
            "gradientTransform": "translate(0 20) scale(1 -1)",
            "gradientUnits": "userSpaceOnUse"
          },
          [
            "stop",
            {
              "offset": "0",
              "stopColor": "#302EC9"
            }
          ],
          [
            "stop",
            {
              "offset": ".45",
              "stopColor": "#302EC9"
            }
          ],
          [
            "stop",
            {
              "offset": ".95",
              "stopColor": "#CACAFB"
            }
          ],
          [
            "stop",
            {
              "offset": "1",
              "stopColor": "#7F7EAF"
            }
          ]
        ]
      ],
      [
        "path",
        {
          "d": "M11.96,11.68s.07-.1.07-.24v-3.87c0-.85.66-1.76,1.59-2.03-.06-.19-.64-2.11-.81-2.65-.17-.56-.67-1.9-1.29-1.9,0,0,0,0-.01,0h0s-.09.05-.13.13c-.32.58-.46,3.02-.46,4.84v2.26c.27.97.91,3.22.96,3.35,0,0,.05.1.09.1h0Z",
          "fill": "url(#g1)"
        }
      ],
      [
        "path",
        {
          "d": "M11.96,11.68s.07-.1.07-.24v-3.87c0-.85.66-1.76,1.59-2.03-.06-.19-.64-2.11-.81-2.65-.17-.56-.67-1.9-1.29-1.9,0,0,0,0-.01,0h0s-.09.05-.13.13c-.32.58-.46,3.02-.46,4.84v2.26c.27.97.91,3.22.96,3.35,0,0,.05.1.09.1h0Z",
          "fill": "url(#g2)"
        }
      ],
      [
        "path",
        {
          "d": "M16.01,5.46h-1.81c-1.21,0-2.17,1.09-2.17,2.11v3.87c0,.14-.04.24-.07.24s-.09-.1-.09-.1c0,0,.07.21.17.21h1.98c.62,0,2.48-.61,2.48-2.52v-3.25c0-.41-.24-.55-.49-.55Z",
          "fill": "url(#g3)"
        }
      ],
      [
        "path",
        {
          "d": "M2.34,17h5.38c2.35,0,3.2-2.03,3.2-3.81v-7.23c0-2.08.19-4.97.61-4.97h-3.23c-.77,0-1.43.82-2.18,2.48-.75,1.66-4.36,11.87-4.52,12.36-.26.79-.02,1.16.74,1.16Z",
          "fill": "url(#g4)"
        }
      ]
    ]
  },
  "github": {
    "kind": "agent-path",
    "agent": "copilot-cli",
    "fill": "currentColor"
  },
  "cloudflare": {
    "kind": "svg",
    "viewBox": "0 0 24 24",
    "nodes": [
      [
        "path",
        {
          "d": "M16.5088 16.8447c.1475-.5068.0908-.9707-.1553-1.3154-.2246-.3164-.6045-.499-1.0615-.5205l-8.6592-.1123a.1559.1559 0 0 1-.1333-.0713c-.0283-.042-.0351-.0986-.021-.1553.0278-.084.1123-.1484.2036-.1562l8.7359-.1123c1.0351-.0489 2.1601-.8868 2.5537-1.9136l.499-1.3013c.0215-.0561.0293-.1128.0147-.168-.5625-2.5463-2.835-4.4453-5.5499-4.4453-2.5039 0-4.6284 1.6177-5.3876 3.8614-.4927-.3658-1.1187-.5625-1.794-.499-1.2026.119-2.1665 1.083-2.2861 2.2856-.0283.31-.0069.6128.0635.894C1.5683 13.171 0 14.7754 0 16.752c0 .1748.0142.3515.0352.5273.0141.083.0844.1475.1689.1475h15.9814c.0909 0 .1758-.0645.2032-.1553l.12-.4268z",
          "fill": "#F38020"
        }
      ],
      [
        "path",
        {
          "d": "M19.2656 11.2813c-.0771 0-.1611 0-.2383.0112-.0566 0-.1054.0415-.127.0976l-.3378 1.1744c-.1475.5068-.0918.9707.1543 1.3164.2256.3164.6055.498 1.0625.5195l1.8437.1133c.0557 0 .1055.0263.1329.0703.0283.043.0351.1074.0214.1562-.0283.084-.1132.1485-.204.1553l-1.921.1123c-1.041.0488-2.1582.8867-2.5527 1.914l-.1406.3585c-.0283.0713.0215.1416.0986.1416h6.5977c.0771 0 .1474-.0489.169-.126.1122-.4082.1757-.837.1757-1.2803 0-2.6025-2.125-4.727-4.7344-4.727",
          "fill": "#FAAE40"
        }
      ]
    ]
  },
  "vercel": {
    "kind": "svg",
    "viewBox": "0 0 24 24",
    "nodes": [
      [
        "path",
        {
          "d": "m12 1.608 12 20.784H0Z",
          "fill": "currentColor"
        }
      ]
    ]
  },
  "devin": {
    "kind": "svg",
    "viewBox": "-19.4123 -10.9524 136.9048 136.9048",
    "nodes": [
      [
        "path",
        {
          "d": "M0 38.6518V14.8349C7.06768e-06 13.7882 0.545676 12.821 1.43146 12.2977L21.5811 0.392519C22.4669 -0.13084 23.5583 -0.13084 24.444 0.392519L44.5937 12.2977C45.4795 12.821 46.0252 13.7882 46.0252 14.835V26.9983C46.1136 31.0401 48.201 34.9385 51.8723 37.1076C55.5435 39.2767 59.8863 39.1775 63.3509 37.2349L73.6442 31.1533C74.53 30.6299 75.6213 30.6299 76.5071 31.1533L96.6568 43.0584C97.5426 43.5818 98.0882 44.549 98.0882 45.5957V69.406C98.0882 70.4527 97.5426 71.4199 96.6568 71.9433L76.5071 83.8485C75.6213 84.3718 74.53 84.3718 73.6442 83.8485L63.4342 77.816C59.9562 75.8284 55.5738 75.7095 51.8732 77.8959C48.202 80.065 46.1146 83.9633 46.0262 88.005V100.165C46.0262 101.212 45.4805 102.179 44.5947 102.702L24.445 114.607C23.5592 115.131 22.4679 115.131 21.5821 114.607L1.43243 102.702C0.546645 102.179 0.000975341 101.212 0.000975341 100.165V76.3547C0.000982408 75.308 0.546652 74.3408 1.43244 73.8175L21.5821 61.9123C22.4679 61.3889 23.5592 61.3889 24.445 61.9123L34.7616 68.0077C38.2221 69.9367 42.5526 70.0305 46.215 67.8666C49.9155 65.6802 52.0061 61.7367 52.063 57.6605C51.9747 53.6187 49.8872 49.3025 46.216 47.1334C42.5447 44.9643 38.202 45.0635 34.7374 47.0061L24.3967 53.1502C23.5071 53.6788 22.4087 53.6783 21.5196 53.1489L1.42323 41.1841C0.542079 40.6595 -7.06754e-06 39.695 0 38.6518Z",
          "fill": "currentColor"
        }
      ]
    ]
  },
  "cursor": {
    "kind": "agent-path",
    "agent": "cursor-cli",
    "fill": "currentColor"
  },
  "antigravity": {
    "kind": "agent-image",
    "agent": "antigravity",
    "rounded": true
  },
  "opencode": {
    "kind": "agent-path",
    "agent": "opencode",
    "fill": "currentColor"
  },
  "cline": {
    "kind": "agent-path",
    "agent": "cline",
    "fill": "currentColor"
  },
  "windsurf": {
    "kind": "svg",
    "viewBox": "50.6636 47.8476 928.3048 928.3048",
    "nodes": [
      [
        "path",
        {
          "d": "M897.246 286.869H889.819C850.735 286.808 819.017 318.46 819.017 357.539V515.589C819.017 547.15 792.93 572.716 761.882 572.716C743.436 572.716 725.02 563.433 714.093 547.85L552.673 317.304C539.28 298.16 517.486 286.747 493.895 286.747C457.094 286.747 423.976 318.034 423.976 356.657V515.619C423.976 547.181 398.103 572.746 366.842 572.746C348.335 572.746 329.949 563.463 319.021 547.881L138.395 289.882C134.316 284.038 125.154 286.93 125.154 294.052V431.892C125.154 438.862 127.285 445.619 131.272 451.34L309.037 705.2C319.539 720.204 335.033 731.344 352.9 735.392C397.616 745.557 438.77 711.135 438.77 667.278V508.406C438.77 476.845 464.339 451.279 495.904 451.279H495.995C515.02 451.279 532.857 460.562 543.785 476.145L705.235 706.661C718.659 725.835 739.327 737.218 763.983 737.218C801.606 737.218 833.841 705.9 833.841 667.308V508.376C833.841 476.815 859.41 451.249 890.975 451.249H897.276C901.233 451.249 904.43 448.053 904.43 444.097V294.021C904.43 290.065 901.233 286.869 897.276 286.869H897.246Z",
          "fill": "currentColor"
        }
      ]
    ]
  }
}

export const PROVIDER_LOGO_IDS = Object.freeze(Object.keys(RAW_MARKS))

/**
 * @typedef {{ kind: 'svg', viewBox: string, nodes: Array<any> }} SvgLogoSpec
 * @typedef {{ kind: 'image', src: string, darkSrc?: string, invertDark?: boolean, rounded?: boolean }} ImageLogoSpec
 * @typedef {SvgLogoSpec | ImageLogoSpec} ProviderLogoSpec
 */

/**
 * Returns the resolved render specification for a canonical logo id.
 * @param {string} id
 * @returns {ProviderLogoSpec | null}
 */
export function providerLogoSpec(id) {
  if (typeof id !== 'string' || !Object.hasOwn(RAW_MARKS, id)) return null
  const entry = RAW_MARKS[id]
  if (entry.kind === 'agent-path') {
    const d = AGENT_LOGOS[entry.agent]?.d
    if (!d) return null
    return { kind: 'svg', viewBox: '0 0 24 24', nodes: [['path', { d, fill: entry.fill }]] }
  }
  if (entry.kind === 'agent-image') {
    const src = AGENT_LOGOS[entry.agent]?.src
    if (!src) return null
    return { kind: 'image', src, invertDark: false, rounded: entry.rounded === true }
  }
  return /** @type {ProviderLogoSpec} */ (entry)
}

const XML_ATTR = {
  fillRule: 'fill-rule',
  clipRule: 'clip-rule',
  clipPath: 'clip-path',
  stopColor: 'stop-color',
  stopOpacity: 'stop-opacity',
  strokeWidth: 'stroke-width',
  strokeMiterlimit: 'stroke-miterlimit',
}

const escapeXml = value => String(value).replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/'/g, '&#39;').replace(/</g, '&lt;').replace(/>/g, '&gt;')

function nodeToXml(node, ink, prefix) {
  const [tag, attrs, ...kids] = node
  let attrStr = ''
  if (attrs) {
    for (const [key, raw] of Object.entries(attrs)) {
      if (raw === undefined || raw === null) continue
      let value = String(raw)
      if (key === 'id' && prefix) value = prefix + value
      else if (prefix && value.startsWith('url(#') && value.endsWith(')')) value = `url(#${prefix}${value.slice(5)}`
      if (value === 'currentColor') value = ink
      attrStr += ` ${XML_ATTR[key] ?? key}="${escapeXml(value)}"`
    }
  }
  if (kids.length === 0) return `<${tag}${attrStr}/>`
  return `<${tag}${attrStr}>${kids.map(child => nodeToXml(child, ink, prefix)).join('')}</${tag}>`
}

/**
 * Serializes a vector provider mark into standalone SVG XML (for React Native SvgXml).
 * @param {string} id
 * @param {{ ink?: string, prefix?: string }} [options]
 * @returns {string | null}
 */
export function providerSvgXml(id, { ink = '#141414', prefix = '' } = {}) {
  const spec = providerLogoSpec(id)
  if (!spec || spec.kind !== 'svg') return null
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${escapeXml(spec.viewBox)}" fill="none">${spec.nodes.map(node => nodeToXml(node, ink, prefix)).join('')}</svg>`
}
