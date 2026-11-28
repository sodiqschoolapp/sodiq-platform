import { Controller, Get, HttpCode, Post, Put } from '@nestjs/common';
import {
  subscriptionCancelSchema,
  subscriptionChoicesSchema,
  subscriptionEditSchema,
  subscriptionListSchema,
  subscriptionParamsSchema,
  subscriptionRecordSchema,
  subscriptionSchema,
  subscriptionVersionSchema,
  type Subscription,
  type SubscriptionCancel,
  type SubscriptionChoices,
  type SubscriptionEdit,
  type SubscriptionList,
  type SubscriptionParams,
  type SubscriptionRecord,
  type SubscriptionVersion,
} from '@sodiq/shared';
import { RequestId } from '../../http/request-id.js';
import { Returns, ValidBody, ValidParams } from '../../http/schemas.js';
import { Requires } from '../access/access.decorators.js';
import { CurrentAccess, type Access } from '../access/permission.guard.js';
import { Subscriptions } from './subscriptions.service.js';

/**
 * The Subscriptions page under Setup (`03`, Subscriptions; task 11.28, pull request #406): the
 * Super Admin's alone, under the area `subscriptions`. Each route works for the branch of the
 * request, whose time zone gives "today" for the days left and the marks (plan decision 6); the
 * rows are of the whole school. None is open to integration keys (`key-routes.ts`).
 */
@Controller('setup')
export class SubscriptionsController {
  constructor(private readonly subscriptions: Subscriptions) {}

  @Get('subscriptions')
  @Requires('subscriptions', 'view')
  @Returns(subscriptionListSchema)
  list(@CurrentAccess() access: Access): Promise<SubscriptionList> {
    return this.subscriptions.list(access);
  }

  /** The branches and the active staff the side panel offers. */
  @Get('subscriptions/choices')
  @Requires('subscriptions', 'view')
  @Returns(subscriptionChoicesSchema)
  choices(@CurrentAccess() access: Access): Promise<SubscriptionChoices> {
    return this.subscriptions.choices(access);
  }

  @Post('subscriptions')
  @Requires('subscriptions', 'create')
  @Returns(subscriptionSchema)
  create(
    @CurrentAccess() access: Access,
    @ValidBody(subscriptionRecordSchema) record: SubscriptionRecord,
    @RequestId() requestId: string,
  ): Promise<Subscription> {
    return this.subscriptions.create(access, record, requestId);
  }

  @Put('subscriptions/:id')
  @Requires('subscriptions', 'edit')
  @Returns(subscriptionSchema)
  edit(
    @CurrentAccess() access: Access,
    @ValidParams(subscriptionParamsSchema) params: SubscriptionParams,
    @ValidBody(subscriptionEditSchema) body: SubscriptionEdit,
    @RequestId() requestId: string,
  ): Promise<Subscription> {
    return this.subscriptions.edit(access, params.id, body, requestId);
  }

  /** "Renewed": the next renewal one billing period forward. */
  @Post('subscriptions/:id/renewed')
  @HttpCode(200)
  @Requires('subscriptions', 'edit')
  @Returns(subscriptionSchema)
  renewed(
    @CurrentAccess() access: Access,
    @ValidParams(subscriptionParamsSchema) params: SubscriptionParams,
    @ValidBody(subscriptionVersionSchema) body: SubscriptionVersion,
    @RequestId() requestId: string,
  ): Promise<Subscription> {
    return this.subscriptions.renewed(access, params.id, body.version, requestId);
  }

  @Post('subscriptions/:id/cancel')
  @HttpCode(200)
  @Requires('subscriptions', 'archive')
  @Returns(subscriptionSchema)
  cancel(
    @CurrentAccess() access: Access,
    @ValidParams(subscriptionParamsSchema) params: SubscriptionParams,
    @ValidBody(subscriptionCancelSchema) body: SubscriptionCancel,
    @RequestId() requestId: string,
  ): Promise<Subscription> {
    return this.subscriptions.cancel(access, params.id, body, requestId);
  }

  @Post('subscriptions/:id/restore')
  @HttpCode(200)
  @Requires('subscriptions', 'archive')
  @Returns(subscriptionSchema)
  restore(
    @CurrentAccess() access: Access,
    @ValidParams(subscriptionParamsSchema) params: SubscriptionParams,
    @ValidBody(subscriptionVersionSchema) body: SubscriptionVersion,
    @RequestId() requestId: string,
  ): Promise<Subscription> {
    return this.subscriptions.restore(access, params.id, body.version, requestId);
  }
}
