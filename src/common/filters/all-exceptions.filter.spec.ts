import { ArgumentsHost, BadRequestException, HttpStatus } from '@nestjs/common';
import { QueryFailedError } from 'typeorm';
import { AllExceptionsFilter } from './all-exceptions.filter';

describe('AllExceptionsFilter', () => {
  let filter: AllExceptionsFilter;
  let statusMock: jest.Mock;
  let jsonMock: jest.Mock;
  let host: ArgumentsHost;

  beforeEach(() => {
    filter = new AllExceptionsFilter();
    jsonMock = jest.fn();
    statusMock = jest.fn().mockReturnValue({ json: jsonMock });
    host = {
      switchToHttp: () => ({
        getResponse: () => ({ status: statusMock }),
        getRequest: () => ({ method: 'GET', url: '/test' }),
      }),
    } as unknown as ArgumentsHost;
  });

  it('formats HttpException properly', () => {
    filter.catch(new BadRequestException('Invalid payload'), host);

    expect(statusMock).toHaveBeenCalledWith(HttpStatus.BAD_REQUEST);
    expect(jsonMock).toHaveBeenCalledWith(
      expect.objectContaining({
        statusCode: HttpStatus.BAD_REQUEST,
        message: 'Invalid payload',
        path: '/test',
      }),
    );
  });

  it('maps Postgres unique violation (23505) to 409 Conflict', () => {
    const error = new QueryFailedError('INSERT', [], {
      code: '23505',
      name: 'error',
      message: 'duplicate key',
    });

    filter.catch(error, host);

    expect(statusMock).toHaveBeenCalledWith(HttpStatus.CONFLICT);
    expect(jsonMock).toHaveBeenCalledWith(
      expect.objectContaining({ statusCode: HttpStatus.CONFLICT }),
    );
  });

  it('maps Postgres invalid input syntax (22P02) to 400 Bad Request', () => {
    const error = new QueryFailedError('SELECT', [], {
      code: '22P02',
      name: 'error',
      message: 'invalid input syntax for type uuid',
    });

    filter.catch(error, host);

    expect(statusMock).toHaveBeenCalledWith(HttpStatus.BAD_REQUEST);
  });

  it('maps Postgres FK violation (23503) to 400 Bad Request', () => {
    const error = new QueryFailedError('INSERT', [], {
      code: '23503',
      name: 'error',
      message: 'foreign key violation',
    });

    filter.catch(error, host);

    expect(statusMock).toHaveBeenCalledWith(HttpStatus.BAD_REQUEST);
  });

  it('handles unknown errors as 500 without leaking internals', () => {
    filter.catch(new Error('sensitive database password'), host);

    expect(statusMock).toHaveBeenCalledWith(HttpStatus.INTERNAL_SERVER_ERROR);
    expect(jsonMock).toHaveBeenCalledWith(
      expect.objectContaining({
        statusCode: HttpStatus.INTERNAL_SERVER_ERROR,
        message: 'Internal server error',
      }),
    );
  });
});
