import { fromViemNameToX402Network } from './utils.js'

import {
  verify as x402Verify,
  settle as x402Settle
} from 'x402/facilitator'

import {
  createConnectedClient,
  createSigner,
  SupportedEVMNetworks
} from 'x402/types'

export const DEFAULT_MIN_CONFIRMATIONS = 1

export class Facilitator {
  constructor (options) {
    if (!options.evmPrivateKey) {
      throw new Error('Facilitator: evmPrivateKey is required')
    }
    if (!options.networks || options.networks.length === 0) {
      throw new Error('Facilitator: at least one EVM network is required')
    }

    this.evmPrivateKey = options.evmPrivateKey
    this.networks = options.networks
    this.minConfirmations =
      options.minConfirmations ?? DEFAULT_MIN_CONFIRMATIONS
  }

  /**
   * Returns the list of payment "kinds" this facilitator supports.
   *
   * @returns Object with array of supported payment kinds
   */
  listSupportedKinds () {
    const kinds = this.networks.map((chain) => ({
      x402Version: 1,
      scheme: 'exact',
      network: fromViemNameToX402Network(chain)
    }))

    return { kinds }
  }

  /**
   * Verifies a payment authorization without settling it on-chain.
   *
   * Checks the signature and payment details are valid according to the
   * payment requirements.
   *
   * @param paymentPayload The signed payment authorization
   * @param paymentRequirements The expected payment details
   * @returns Verification result with validity and payer address
   */
  async verifyPayment (paymentPayload, paymentRequirements) {
    const requestedNetwork = paymentRequirements.network

    const locallySupported = this.networks.some(
      (chain) => fromViemNameToX402Network(chain) === requestedNetwork
    )
    if (!locallySupported) {
      return { isValid: false }
    }

    if (!SupportedEVMNetworks.includes(requestedNetwork)) {
      return { isValid: false }
    }

    const client = createConnectedClient(requestedNetwork)

    const resp = await x402Verify(
      client,
      paymentPayload,
      paymentRequirements,
      undefined
    )

    return {
      isValid: resp.isValid,
      payer: resp.payer
    }
  }

  /**
   * Settles a payment by broadcasting the transaction to the blockchain.
   *
   * Creates a transaction from the payment authorization and broadcasts it
   * to the appropriate network.
   *
   * @param paymentPayload The signed payment authorization
   * @param paymentRequirements The expected payment details
   * @returns Settlement result with transaction hash and status
   */
  async settlePayment (paymentPayload, paymentRequirements) {
    const requestedNetwork = paymentRequirements.network

    const locallySupported = this.networks.some(
      (chain) => fromViemNameToX402Network(chain) === requestedNetwork
    )
    if (!locallySupported) {
      return {
        success: false,
        transaction: '',
        network: requestedNetwork
      }
    }

    if (!SupportedEVMNetworks.includes(requestedNetwork)) {
      return {
        success: false,
        transaction: '',
        network: requestedNetwork
      }
    }

    const signer = await createSigner(requestedNetwork, this.evmPrivateKey)

    const resp = await x402Settle(
      signer,
      paymentPayload,
      paymentRequirements,
      undefined
    )

    return {
      success: resp.success,
      errorReason: resp.errorReason,
      transaction: resp.transaction,
      network: resp.network,
      payer: resp.payer
    }
  }

  /**
   * handleRequest()
   *
   * Framework-agnostic HTTP request handler for facilitator endpoints.
   * Handles GET /supported, POST /verify, and POST /settle.
   *
   * Returns a standard { status, body } response that can be used with any framework.
   *
   * @example
   * // Hono
   * app.all("/facilitator/*", async (c) => {
   *   const response = await facilitator.handleRequest({
   *     method: c.req.method,
   *     path: c.req.path.replace("/facilitator", ""),
   *     body: await c.req.json().catch(() => undefined)
   *   });
   *   return c.json(response.body, response.status);
   * });
   *
   * @example
   * // Express
   * app.all("/facilitator/*", async (req, res) => {
   *   const response = await facilitator.handleRequest({
   *     method: req.method,
   *     path: req.path.replace("/facilitator", ""),
   *     body: req.body
   *   });
   *   res.status(response.status).json(response.body);
   * });
   */
  async handleRequest (request) {
    const { method, path, body } = request

    // GET /supported
    if (method === 'GET' && path === '/supported') {
      return {
        status: 200,
        body: this.listSupportedKinds()
      }
    }

    // POST /verify
    if (method === 'POST' && path === '/verify') {
      try {
        if (!body?.paymentPayload || !body?.paymentRequirements) {
          return {
            status: 400,
            body: { error: 'Missing paymentPayload or paymentRequirements' }
          }
        }

        const result = await this.verifyPayment(
          body.paymentPayload,
          body.paymentRequirements
        )

        return {
          status: 200,
          body: result
        }
      } catch (error) {
        return {
          status: 400,
          body: {
            error: 'Failed to verify payment',
            message: error instanceof Error ? error.message : 'Unknown error'
          }
        }
      }
    }

    // POST /settle
    if (method === 'POST' && path === '/settle') {
      try {
        if (!body?.paymentPayload || !body?.paymentRequirements) {
          return {
            status: 400,
            body: { error: 'Missing paymentPayload or paymentRequirements' }
          }
        }

        const result = await this.settlePayment(
          body.paymentPayload,
          body.paymentRequirements
        )

        return {
          status: 200,
          body: result
        }
      } catch (error) {
        return {
          status: 400,
          body: {
            error: 'Failed to settle payment',
            message: error instanceof Error ? error.message : 'Unknown error'
          }
        }
      }
    }

    // 404 - Not Found
    return {
      status: 404,
      body: { error: 'Not found' }
    }
  }
}
