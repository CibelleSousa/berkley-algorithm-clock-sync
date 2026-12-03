#define NAPI_VERSION 8
#include <mpi.h>
#include <node_api.h>
#include <stdio.h>

/**
 * Converte um código de erro do Open MPI em uma exceção JavaScript legível.
 */
static void throw_mpi_error(napi_env env, int error_code, const char *operation) {
  char mpi_message[MPI_MAX_ERROR_STRING];
  int length = 0;
  MPI_Error_string(error_code, mpi_message, &length);

  char full_message[MPI_MAX_ERROR_STRING + 128];
  snprintf(full_message, sizeof(full_message), "Falha em %s: %s", operation, mpi_message);
  napi_throw_error(env, "MPI_ERROR", full_message);
}

/**
 * Inicializa o ambiente MPI no processo atual caso ainda não tenha sido iniciado.
 */
static napi_value mpi_addon_init(napi_env env, napi_callback_info info) {
  (void)info;

  int already_initialized = 0;
  MPI_Initialized(&already_initialized);

  // O padrão MPI proíbe múltiplas chamadas a MPI_Init no mesmo processo.
  if (!already_initialized) {
    int status = MPI_Init(NULL, NULL);
    if (status != MPI_SUCCESS) {
      throw_mpi_error(env, status, "MPI_Init");
      return NULL;
    }
  }

  napi_value undefined_result;
  napi_get_undefined(env, &undefined_result);
  return undefined_result;
}

/**
 * Encerra de forma segura a participação do processo no ambiente MPI.
 */
static napi_value mpi_addon_finalize(napi_env env, napi_callback_info info) {
  (void)info;

  int initialized = 0;
  int finalized = 0;
  MPI_Initialized(&initialized);
  MPI_Finalized(&finalized);

  // Evita abortar o runtime caso o encerramento seja chamado fora de ordem em blocos finally.
  if (initialized && !finalized) {
    int status = MPI_Finalize();
    if (status != MPI_SUCCESS) {
      throw_mpi_error(env, status, "MPI_Finalize");
      return NULL;
    }
  }

  napi_value undefined_result;
  napi_get_undefined(env, &undefined_result);
  return undefined_result;
}

/**
 * Obtém o identificador único (rank) deste processo dentro de MPI_COMM_WORLD.
 */
static napi_value mpi_addon_comm_rank(napi_env env, napi_callback_info info) {
  (void)info;

  int rank = 0;
  int status = MPI_Comm_rank(MPI_COMM_WORLD, &rank);
  if (status != MPI_SUCCESS) {
    throw_mpi_error(env, status, "MPI_Comm_rank");
    return NULL;
  }

  napi_value result;
  napi_create_int32(env, rank, &result);
  return result;
}

/**
 * Obtém a quantidade total de processos (N) instanciados em MPI_COMM_WORLD.
 */
static napi_value mpi_addon_comm_size(napi_env env, napi_callback_info info) {
  (void)info;

  int size = 0;
  int status = MPI_Comm_size(MPI_COMM_WORLD, &size);
  if (status != MPI_SUCCESS) {
    throw_mpi_error(env, status, "MPI_Comm_size");
    return NULL;
  }

  napi_value result;
  napi_create_int32(env, size, &result);
  return result;
}

/**
 * Envia um valor numérico em ponto flutuante (MPI_DOUBLE) usando MPI_Send bloqueante.
 */
static napi_value mpi_addon_send_double(napi_env env, napi_callback_info info) {
  size_t argc = 3;
  napi_value args[3];
  napi_get_cb_info(env, info, &argc, args, NULL, NULL);

  if (argc < 3) {
    napi_throw_type_error(env, NULL, "sendDouble exige 3 argumentos: (value, destinationRank, tag).");
    return NULL;
  }

  double value = 0.0;
  int32_t destination_rank = 0;
  int32_t tag = 0;

  if (napi_get_value_double(env, args[0], &value) != napi_ok ||
      napi_get_value_int32(env, args[1], &destination_rank) != napi_ok ||
      napi_get_value_int32(env, args[2], &tag) != napi_ok) {
    napi_throw_type_error(env, NULL, "Tipos inválidos em sendDouble: esperado (number, number, number).");
    return NULL;
  }

  int status = MPI_Send(&value, 1, MPI_DOUBLE, destination_rank, tag, MPI_COMM_WORLD);
  if (status != MPI_SUCCESS) {
    throw_mpi_error(env, status, "MPI_Send");
    return NULL;
  }

  napi_value undefined_result;
  napi_get_undefined(env, &undefined_result);
  return undefined_result;
}

/**
 * Recebe um valor numérico em ponto flutuante (MPI_DOUBLE) usando MPI_Recv bloqueante.
 */
static napi_value mpi_addon_recv_double(napi_env env, napi_callback_info info) {
  size_t argc = 2;
  napi_value args[2];
  napi_get_cb_info(env, info, &argc, args, NULL, NULL);

  if (argc < 2) {
    napi_throw_type_error(env, NULL, "recvDouble exige 2 argumentos: (sourceRank, tag).");
    return NULL;
  }

  int32_t source_rank = 0;
  int32_t tag = 0;

  if (napi_get_value_int32(env, args[0], &source_rank) != napi_ok ||
      napi_get_value_int32(env, args[1], &tag) != napi_ok) {
    napi_throw_type_error(env, NULL, "Tipos inválidos em recvDouble: esperado (number, number).");
    return NULL;
  }

  double received_value = 0.0;
  int status = MPI_Recv(
      &received_value,
      1,
      MPI_DOUBLE,
      source_rank,
      tag,
      MPI_COMM_WORLD,
      MPI_STATUS_IGNORE);

  if (status != MPI_SUCCESS) {
    throw_mpi_error(env, status, "MPI_Recv");
    return NULL;
  }

  napi_value result;
  napi_create_double(env, received_value, &result);
  return result;
}

/**
 * Sincroniza a execução de todos os processos de MPI_COMM_WORLD em uma barreira.
 */
static napi_value mpi_addon_barrier(napi_env env, napi_callback_info info) {
  (void)info;

  int status = MPI_Barrier(MPI_COMM_WORLD);
  if (status != MPI_SUCCESS) {
    throw_mpi_error(env, status, "MPI_Barrier");
    return NULL;
  }

  napi_value undefined_result;
  napi_get_undefined(env, &undefined_result);
  return undefined_result;
}

/**
 * Registra e exporta as funções nativas para consumo no TypeScript via Node-API.
 */
static napi_value init_module(napi_env env, napi_value exports) {
  napi_property_descriptor properties[] = {
      {"init", NULL, mpi_addon_init, NULL, NULL, NULL, napi_default, NULL},
      {"finalize", NULL, mpi_addon_finalize, NULL, NULL, NULL, napi_default, NULL},
      {"commRank", NULL, mpi_addon_comm_rank, NULL, NULL, NULL, napi_default, NULL},
      {"commSize", NULL, mpi_addon_comm_size, NULL, NULL, NULL, napi_default, NULL},
      {"sendDouble", NULL, mpi_addon_send_double, NULL, NULL, NULL, napi_default, NULL},
      {"recvDouble", NULL, mpi_addon_recv_double, NULL, NULL, NULL, napi_default, NULL},
      {"barrier", NULL, mpi_addon_barrier, NULL, NULL, NULL, napi_default, NULL},
  };

  size_t property_count = sizeof(properties) / sizeof(properties[0]);
  if (napi_define_properties(env, exports, property_count, properties) != napi_ok) {
    napi_throw_error(env, NULL, "Falha ao registrar propriedades do módulo nativo MPI.");
    return NULL;
  }

  return exports;
}

NAPI_MODULE(NODE_GYP_MODULE_NAME, init_module)
